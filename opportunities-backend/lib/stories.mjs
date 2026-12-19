/**
 * Beneficiary feedback + success stories — shared helpers.
 *
 * Schema shape (bsusa-stories-prod):
 *   pk = STORY#<uuid>, sk = META
 *     Private feedback fields (admin-only — never cross public API):
 *       satisfaction           number 1-5
 *       assistanceDescription  string (what we did for them)
 *       outcome                string (how it helped)
 *       suggestions            string (improvement ideas)
 *     Optional testimonial (may be publication-approved):
 *       testimonial            string
 *     Optional display attribution:
 *       beneficiaryFirstName   string
 *       pseudonym              string
 *     Publication consent (ALL fields default false, must be
 *     explicitly checked by beneficiary on submit):
 *       consentPublishText     bool
 *       consentPublishName     bool
 *       consentPublishPhoto    bool
 *     Minor flag + parent-authorization attestation:
 *       isMinor                bool
 *       parentAuthorized       bool
 *     Admin-derived state:
 *       publicationStatus      'draft' | 'published' | 'revoked' | 'anonymized'
 *       publicationScope       object echoing the approved subset
 *       featured               'yes' | 'no'   (STRING for GSI sparsity)
 *       featuredOrder          number
 *       opportunitySlug?       string
 *       applicationId?         string
 *     Consent + revocation audit:
 *       consentVersion         string ("2026-12")
 *       consentCapturedAt      ISO
 *       revocationLog          array of { at, by, reason, scope }
 *     Admin-translated public display per locale:
 *   pk = STORY#<uuid>, sk = I18N#<loc>
 *     displayTitle, displayBody, displayAttribution
 *
 * Invitations (bsusa-story-invitations-prod):
 *   pk = INVITE#<token>  (48-char URL-safe random)
 *     beneficiaryEmail, beneficiaryName, scope ('general' | 'opportunity' |
 *     'application'), opportunitySlug?, applicationId?, sentBy, sentAt,
 *     expiresAt (ISO), expiresAtEpoch (unix seconds — TTL), usedAt?,
 *     revokedAt?, storyId? (populated on use), consentVersion
 *
 * Token: 32 bytes of randomness, base64url (no padding) — 43 chars.
 * Collision-resistant. Cannot be enumerated.
 */

import { randomBytes } from 'node:crypto';

export const CONSENT_VERSION = '2026-12';
export const INVITATION_TTL_DAYS = 30;

/**
 * Generate a cryptographically random, URL-safe invitation token.
 * 32 bytes of randomness → 43 base64url characters.
 */
export function newInvitationToken() {
  return randomBytes(32).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Sanitize a feedback submission payload. Returns a cleaned object
 * ready to write + the per-locale publication defaults. Caller is
 * responsible for merging with the invitation record and enforcing
 * one-time use of the token.
 */
export function sanitizeFeedbackSubmission(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {
    satisfaction: Number.isFinite(Number(raw.satisfaction)) ? Math.max(1, Math.min(5, Math.trunc(Number(raw.satisfaction)))) : null,
    assistanceDescription: str(raw.assistanceDescription, 2000),
    outcome: str(raw.outcome, 2000),
    suggestions: str(raw.suggestions, 2000),
    testimonial: str(raw.testimonial, 3000),
    beneficiaryFirstName: str(raw.beneficiaryFirstName, 80),
    pseudonym: str(raw.pseudonym, 80),
    // Publication consents — default FALSE. Only set true if payload
    // explicitly sent `true` AND testimonial is non-empty (consent to
    // publish nothing is meaningless).
    consentPublishText: raw.consentPublishText === true && !!str(raw.testimonial, 1),
    consentPublishName: raw.consentPublishName === true,
    consentPublishPhoto: raw.consentPublishPhoto === true,
    isMinor: raw.isMinor === true,
    parentAuthorized: raw.parentAuthorized === true,
  };
  return out;
}

export function str(v, max) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return s.length > max ? s.slice(0, max) : s;
}

/**
 * Validate the sanitized payload. Returns a stable error-code string
 * or null if valid. All messages are stable tokens; the frontend maps
 * to localized text.
 */
export function validateFeedbackSubmission(data) {
  // Satisfaction is required (feedback with no rating is incomplete).
  if (data.satisfaction === null) return 'missing_satisfaction';
  // Admin requires at least one of {description, outcome} so an invite
  // form that's completely empty can't produce a meaningful record.
  if (!data.assistanceDescription && !data.outcome) {
    return 'missing_description_or_outcome';
  }
  // Minor-protection: if isMinor is set, parent attestation must be
  // present. The backend enforces this — a bypassed client payload
  // can't sneak a minor's identifying details past us.
  if (data.isMinor && !data.parentAuthorized) return 'minor_requires_parent_authorization';
  // Consistency: if the beneficiary is a minor, name/photo publish
  // consents are IGNORED (overridden to false at store time). Spec:
  // "Do not publish children's names", "Do not publish identifiable
  // photographs of children". We don't error — we just ensure the
  // stored record reflects the policy regardless of what was sent.
  return null;
}

/**
 * Apply minor-safety overrides to the sanitized payload. Called
 * server-side before write, so the DDB record is policy-compliant by
 * construction.
 */
export function applyMinorOverrides(data) {
  if (!data.isMinor) return data;
  return {
    ...data,
    beneficiaryFirstName: '',
    pseudonym: data.pseudonym || 'A family we served',
    consentPublishName: false,
    consentPublishPhoto: false,
  };
}

// ────────────────────────── JPEG EXIF strip ────────────────────────
//
// Pure-JS JPEG parser that strips EXIF (APP1), Photoshop (APP13), and
// Adobe (APP14) markers. Smaller + safer than pulling in `sharp` for
// the Lambda bundle. Only JPEG is supported — admin UI rejects other
// types client-side AND server-side.
//
// References:
//   - JPEG spec ISO/IEC 10918-1, segment markers 0xFFXX
//   - APP1 = 0xFFE1 carries EXIF (and XMP); APP13 = 0xFFED carries IPTC
//   - APP14 = 0xFFEE carries Adobe metadata including color transform
//   - SOS = 0xFFDA begins compressed image data; stop parsing markers
//     and copy the rest verbatim.
//
// Throws on malformed JPEG. Returns a Buffer with the stripped bytes.

export function isJpegBuffer(buf) {
  return buf && buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

export function stripJpegMetadata(buf) {
  if (!isJpegBuffer(buf)) throw new Error('not_jpeg');
  const out = [0xff, 0xd8]; // SOI
  let i = 2;
  const KILL = new Set([0xe1 /* APP1 EXIF */, 0xed /* APP13 */, 0xee /* APP14 */]);
  while (i < buf.length) {
    if (buf[i] !== 0xff) throw new Error('bad_marker');
    let marker = buf[i + 1];
    // Fill bytes: skip 0xFF padding before next marker.
    while (marker === 0xff) {
      i += 1;
      marker = buf[i + 1];
    }
    // Start-of-scan — copy the rest verbatim (compressed image data).
    if (marker === 0xda) {
      for (let j = i; j < buf.length; j++) out.push(buf[j]);
      break;
    }
    // Markers without a length payload (RST0..RST7, SOI, EOI, TEM).
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      out.push(0xff, marker);
      i += 2;
      continue;
    }
    // Everything else has a 16-bit big-endian segment length (inclusive).
    if (i + 4 > buf.length) throw new Error('truncated_segment');
    const segLen = (buf[i + 2] << 8) | buf[i + 3];
    if (segLen < 2) throw new Error('bad_segment_length');
    if (i + 2 + segLen > buf.length) throw new Error('segment_exceeds_buffer');
    if (KILL.has(marker)) {
      // Drop the whole segment (marker + length + payload).
      i += 2 + segLen;
      continue;
    }
    for (let j = i; j < i + 2 + segLen; j++) out.push(buf[j]);
    i += 2 + segLen;
  }
  return Buffer.from(out);
}
