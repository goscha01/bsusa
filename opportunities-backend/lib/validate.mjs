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
        answers[k] = v.slice(0, 5000);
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

// ──────────────────────── FORM schema (PR-D3) ─────────────────────────

/**
 * Field types supported by the configurable form builder. Each type
 * maps to a native HTML input + a constrained validator in
 * `validateAnswerForField`. `shortText` is a single-line input,
 * `longText` a textarea. `select` requires `options`; `checkbox`
 * stores a boolean.
 */
export const FORM_FIELD_TYPES = new Set([
  'shortText',
  'longText',
  'number',
  'email',
  'phone',
  'date',
  'select',
  'checkbox',
]);

/** Field-id must match the DDB answer-key regex too (a-zA-Z0-9_, ≤40). */
const FIELD_ID_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,39}$/;

/**
 * Sanitize a single field's i18n payload. Each locale entry has
 * optional label / placeholder / help text. Missing locales fall back
 * to English at render time; missing English falls back to the legacy
 * `i18nLabelKey` dictionary lookup.
 */
function sanitizeFieldI18n(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const out = {};
  for (const loc of ['en', 'ru', 'es']) {
    const entry = raw[loc];
    if (!entry || typeof entry !== 'object') continue;
    const label = str(entry.label, 120);
    const placeholder = str(entry.placeholder, 160);
    const help = str(entry.help, 400);
    if (!label && !placeholder && !help) continue;
    out[loc] = {};
    if (label) out[loc].label = label;
    if (placeholder) out[loc].placeholder = placeholder;
    if (help) out[loc].help = help;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Sanitize a select field's `options` array. Each option carries a
 * machine `value` (stored in the application record) and a per-locale
 * display label (shown to the applicant). Values must be unique.
 */
function sanitizeFieldOptions(raw) {
  if (!Array.isArray(raw)) return undefined;
  const out = [];
  const seenValues = new Set();
  for (const o of raw.slice(0, 50)) {
    if (!o || typeof o !== 'object') continue;
    const value = str(o.value, 60);
    if (!value || !/^[a-zA-Z0-9_\-]+$/.test(value)) continue;
    if (seenValues.has(value)) continue;
    seenValues.add(value);
    const i18n = sanitizeFieldI18n(o.i18n);
    out.push({ value, i18n });
  }
  return out.length > 0 ? out : undefined;
}

/**
 * Sanitize + normalize a form schema payload from the admin UI. Drops
 * unknown fields, caps constraints, dedupes ids. Returns
 * `{ fields: [...] }` ready to write verbatim to the FORM row.
 *
 * Rejected input (duplicate ids, missing required constraints, unknown
 * type) is silently dropped rather than erroring so a partially-valid
 * save still goes through. The admin UI side-renders a warning if the
 * returned field count differs from what was submitted.
 */
export function sanitizeFormSchema(payload) {
  if (!payload || typeof payload !== 'object') return { fields: [] };
  const rawFields = Array.isArray(payload.fields) ? payload.fields : [];
  const fields = [];
  const seenIds = new Set();
  for (const raw of rawFields.slice(0, 40)) {
    if (!raw || typeof raw !== 'object') continue;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!FIELD_ID_RE.test(id)) continue;
    if (seenIds.has(id)) continue;
    const type = typeof raw.type === 'string' ? raw.type.trim() : '';
    if (!FORM_FIELD_TYPES.has(type)) continue;

    const field = {
      id,
      type,
      required: bool(raw.required),
    };

    if (type === 'longText' || type === 'shortText') {
      const n = Number(raw.maxLength);
      field.maxLength = Number.isFinite(n) && n > 0 ? Math.min(Math.trunc(n), 5000) : 500;
    } else if (type === 'number') {
      if (raw.min !== undefined && raw.min !== null && raw.min !== '') {
        const n = Number(raw.min);
        if (Number.isFinite(n)) field.min = n;
      }
      if (raw.max !== undefined && raw.max !== null && raw.max !== '') {
        const n = Number(raw.max);
        if (Number.isFinite(n)) field.max = n;
      }
    } else if (type === 'select') {
      const options = sanitizeFieldOptions(raw.options);
      if (!options) continue; // a select without options is meaningless
      field.options = options;
    }

    const i18n = sanitizeFieldI18n(raw.i18n);
    if (i18n) field.i18n = i18n;
    // Preserve legacy `i18nLabelKey` so existing SwimRight FORM row survives round-trips.
    if (typeof raw.i18nLabelKey === 'string' && raw.i18nLabelKey.trim()) {
      field.i18nLabelKey = str(raw.i18nLabelKey, 80);
    }

    // Conditional visibility (PR-D3-UX §6). Accepts the admin shape
    // `{ fieldId, equals }`. Validated AFTER all fields are collected
    // (below) so we can reject references to unknown or later fields
    // and break any circular dependency chain.
    if (raw.showIf && typeof raw.showIf === 'object') {
      const fid = typeof raw.showIf.fieldId === 'string' ? raw.showIf.fieldId.trim() : '';
      if (FIELD_ID_RE.test(fid)) {
        let eq = raw.showIf.equals;
        if (typeof eq === 'string') eq = str(eq, 60);
        else if (typeof eq === 'boolean') { /* keep */ }
        else if (typeof eq === 'number' && Number.isFinite(eq)) { /* keep */ }
        else eq = null;
        if (eq !== null && eq !== '') field.showIf = { fieldId: fid, equals: eq };
      }
    }

    seenIds.add(id);
    fields.push(field);
  }

  // Post-pass: strip showIf where the referenced field is unknown,
  // where it points at a non-conditional-capable field, or where it
  // forms a cycle. Conditional-capable = select | checkbox (the only
  // types whose stored value is a stable identifier the UI picks from).
  const byId = new Map(fields.map((f) => [f.id, f]));
  function hasCycle(startId) {
    const seen = new Set();
    let cur = byId.get(startId);
    while (cur?.showIf) {
      if (seen.has(cur.id)) return true;
      seen.add(cur.id);
      cur = byId.get(cur.showIf.fieldId);
    }
    return false;
  }
  for (const f of fields) {
    if (!f.showIf) continue;
    const target = byId.get(f.showIf.fieldId);
    if (!target) { delete f.showIf; continue; }
    if (target.type !== 'select' && target.type !== 'checkbox') {
      delete f.showIf;
      continue;
    }
    if (target.type === 'select') {
      const values = (target.options || []).map((o) => o.value);
      if (!values.includes(String(f.showIf.equals))) { delete f.showIf; continue; }
    }
    if (target.type === 'checkbox') {
      const eq = f.showIf.equals;
      if (eq !== true && eq !== false) { delete f.showIf; continue; }
    }
    if (hasCycle(f.id)) { delete f.showIf; continue; }
  }

  return { fields };
}

/**
 * Evaluate whether a field is visible given the current `answers`.
 * Fields without a `showIf` are always visible. A `showIf` field is
 * visible iff the referenced field's answer matches the `equals`
 * value exactly. Missing dependency answer → hidden.
 *
 * Exported so the public form and the admin preview can share logic.
 */
export function isFieldVisible(field, answers) {
  if (!field?.showIf) return true;
  const { fieldId, equals } = field.showIf;
  const v = answers?.[fieldId];
  if (typeof equals === 'boolean') {
    return v === equals || v === String(equals);
  }
  if (typeof equals === 'number') {
    return v === equals || Number(v) === equals;
  }
  return String(v ?? '') === String(equals);
}

/**
 * Validate a single answer value against a field's schema. Returns
 * null on pass; a stable error code otherwise. Caller is responsible
 * for aggregating errors across the full answers object.
 */
export function validateAnswerForField(field, value) {
  const isEmpty =
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '');

  if (field.required && isEmpty) return `required:${field.id}`;
  if (isEmpty) return null; // optional + absent → OK

  switch (field.type) {
    case 'shortText':
    case 'longText':
      if (typeof value !== 'string') return `type:${field.id}`;
      if (field.maxLength && value.length > field.maxLength) return `maxLength:${field.id}`;
      return null;
    case 'number': {
      const n = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(n)) return `type:${field.id}`;
      if (field.min !== undefined && n < field.min) return `min:${field.id}`;
      if (field.max !== undefined && n > field.max) return `max:${field.id}`;
      return null;
    }
    case 'email':
      if (typeof value !== 'string' || !EMAIL_RE.test(value)) return `type:${field.id}`;
      return null;
    case 'phone':
      if (typeof value !== 'string') return `type:${field.id}`;
      // Permissive phone — digits + punctuation, 7-20 chars. Server
      // doesn't dial; admin reads the raw string.
      if (!/^[+()\-\s0-9]{7,20}$/.test(value)) return `type:${field.id}`;
      return null;
    case 'date':
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return `type:${field.id}`;
      }
      return null;
    case 'select': {
      if (typeof value !== 'string') return `type:${field.id}`;
      const allowed = (field.options || []).map((o) => o.value);
      if (!allowed.includes(value)) return `enum:${field.id}`;
      return null;
    }
    case 'checkbox':
      if (typeof value !== 'boolean' && value !== 'true' && value !== 'false') {
        return `type:${field.id}`;
      }
      return null;
    default:
      return `unknown_type:${field.id}`;
  }
}

/**
 * Validate the sanitized `answers` object against a FORM schema.
 * Returns the first error code found, or null if all checks pass.
 *
 * Unknown keys in `answers` are NOT errors — `sanitizeApplication`
 * already drops malformed payloads, and the admin UI is the place
 * where unexpected answer-keys surface for review. The purpose here
 * is to enforce required + per-type constraints that the UI advertises
 * to the applicant.
 *
 * Conditional fields: a field with a `showIf` whose dependency is
 * NOT satisfied is skipped entirely — required-check does not fire
 * and per-type validation does not fire. This mirrors the public
 * form's render-time behavior so a hidden-required-field can never
 * block a submission.
 */
export function validateAnswersAgainstSchema(answers, formFields) {
  if (!Array.isArray(formFields) || formFields.length === 0) return null;
  for (const field of formFields) {
    if (!isFieldVisible(field, answers)) continue;
    const err = validateAnswerForField(field, answers?.[field.id]);
    if (err) return err;
  }
  return null;
}
