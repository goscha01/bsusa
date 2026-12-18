/**
 * Input validation + sanitization. All validators are pure functions
 * exported for unit testing.
 */

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const IDEMPOTENCY_RE = /^[A-Za-z0-9_-]{8,80}$/;
export const COUNTY_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const ZIP_RE = /^\d{5}(-\d{4})?$/;
export const ISO_LOC_RE = /^(en|ru|es)$/;
export const MAX_BODY_BYTES = 64 * 1024;

export const ALLOWED_OPP_STATUSES = new Set([
  'draft',
  'coming_soon',
  'open',
  'limited',
  'waitlist',
  'closed',
  'expired',
  'archived',
]);

/**
 * Statuses where public applications may be accepted. Mirrors
 * `applicationsEnabledForStatus` in [lib/opportunities.ts](../../lib/opportunities.ts).
 * Kept server-authoritative to avoid trusting the client.
 */
export const APPLY_ENABLED_STATUSES = new Set(['open', 'limited', 'waitlist']);

export const ALLOWED_APP_STATUSES = [
  'submitted',
  'under_review',
  'additional_info_requested',
  'referred_to_partner',
  'assessment_scheduled',
  'placement_confirmed',
  'service_in_progress',
  'completed',
  'waitlisted',
  'declined',
  'withdrawn',
];

/** Trim + coerce to string + length cap. Returns empty string on non-string. */
export function str(v, max) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return s.length > max ? s.slice(0, max) : s;
}

/** Coerce to boolean. Accepts true and the string "true"; everything else false. */
export function bool(v) {
  return v === true || v === 'true';
}

/** Coerce + validate age (integer, 0 <= age <= 120). Returns null on invalid. */
export function age(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = typeof v === 'number' ? v : parseInt(String(v), 10);
  if (!Number.isFinite(n)) return null;
  if (n < 0 || n > 120) return null;
  return Math.trunc(n);
}

/** Validate + lowercase a slug. Returns null on invalid. */
export function cleanSlug(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  return SLUG_RE.test(s) ? s : null;
}

export function cleanIdempotencyKey(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return IDEMPOTENCY_RE.test(s) ? s : null;
}

export function cleanLocale(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  return ISO_LOC_RE.test(s) ? s : null;
}

/**
 * Honeypot detection — mirrors the pattern used in submissions-backend.
 * A hidden `hp` field on every form. Any value means a bot filled it.
 */
export function isHoneypot(payload) {
  const v = typeof payload?.hp === 'string' ? payload.hp.trim() : '';
  return !!v;
}

/**
 * Sanitize the opportunity-application payload sent by the frontend.
 * Returns an object with typed fields and no extras. The returned
 * `applicant` + `opportunityAnswers` subsets are what gets stored in
 * DynamoDB; everything else (the raw payload) is discarded.
 *
 * SwimRight-specific extra fields (childAge, swimmingExperience,
 * preferredSchedule, accommodationNotes) are accepted but constrained to
 * known length caps. Per the privacy constraints (amendment §10), we
 * never persist medical documentation, SSN, or immigration-doc IDs. If
 * the client sends unexpected fields, they are dropped.
 */
export function sanitizeApplication(payload) {
  const applicant = {
    parentFirstName: str(payload?.parentFirstName, 80),
    parentLastName: str(payload?.parentLastName, 80),
    email: str(payload?.email, 254),
    phone: str(payload?.phone, 40),
    preferredLanguage: str(payload?.preferredLanguage, 40),
    county: str(payload?.county, 80),
    zip: str(payload?.zip, 10),
  };
  // Opportunity-specific answers. Shape is intentionally permissive —
  // the FORM record in DynamoDB describes the allowed keys per
  // opportunity, and the admin UI shows exactly what came in. We cap
  // every string to a reasonable length and reject unknown-type values.
  const answers = {};
  const raw = payload?.opportunityAnswers;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      if (k.length > 40) continue;
      if (!/^[a-zA-Z0-9_]+$/.test(k)) continue;
      if (typeof v === 'string') {
        answers[k] = v.slice(0, 500);
      } else if (typeof v === 'number' && Number.isFinite(v)) {
        answers[k] = v;
      } else if (typeof v === 'boolean') {
        answers[k] = v;
      }
      // Objects, arrays, null, undefined → dropped.
    }
  }
  // Explicit, shape-stable numeric age (if provided and valid).
  const childAge = age(payload?.childAge);
  if (childAge !== null) answers.childAge = childAge;

  const consents = {
    privacy: bool(payload?.consentPrivacy),
    contactByFoundation: bool(payload?.consentContact),
    shareWithProvider: bool(payload?.consentShareWithProvider),
  };

  return { applicant, answers, consents };
}

/**
 * Required-field validation for a sanitized application. Returns an
 * error-code string or null if valid. Codes are stable tokens that the
 * frontend maps to localized error messages.
 */
export function validateApplication(data) {
  if (!data.applicant.parentFirstName || !data.applicant.parentLastName) {
    return 'missing_name';
  }
  if (!EMAIL_RE.test(data.applicant.email)) return 'invalid_email';
  if (!data.consents.privacy) return 'consent_privacy_required';
  if (!data.consents.contactByFoundation) return 'consent_contact_required';
  return null;
}
