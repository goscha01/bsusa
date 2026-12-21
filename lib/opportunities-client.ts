/**
 * Thin client for the BSUSA opportunities API, shipped in PR-B and
 * deployed per infra/cloudformation/opportunities-backend.yaml.
 *
 *   - GET  /public/opportunities/{slug}            → live state hydration
 *   - POST /public/opportunities/{slug}/apply      → submit an application
 *
 * The base URL is resolved from `NEXT_PUBLIC_OPPORTUNITIES_API_URL` at
 * build time. When unset, every helper returns a `configured: false`
 * marker so the UI can render a "service temporarily unavailable" state
 * instead of silently succeeding (same pattern as `lib/submissions.ts`).
 *
 * Trailing slashes are intentionally stripped from the URL — API Gateway
 * HTTP v2 matches routes strictly and `GET /public/opportunities/{slug}/`
 * returns 404 while `GET /public/opportunities/{slug}` returns 200.
 */

const MAX_BODY_BYTES = 64 * 1024;

export interface OpportunityLiveState {
  slug: string;
  status:
    | 'draft'
    | 'coming_soon'
    | 'open'
    | 'limited'
    | 'waitlist'
    | 'closed'
    | 'expired'
    | 'archived';
  category: string;
  providerId: string;
  providerWebsite: string;
  serviceLocation: string;
  countiesServed: string[];
  languagesAvailable: string[];
  cost: string;
  capacityType: string;
  capacityMin: number | null;
  capacityMax: number | null;
  confirmedPlacements: number;
  remainingAvailability: number | null;
  lastAvailabilityUpdate?: string;
  serviceStart: string | null;
  serviceEnd: string | null;
  applicationDeadline?: string | null;
}

/**
 * Localized label/placeholder/help for a single form field or select
 * option. Populated per-locale from the admin form builder; missing
 * locales fall back to English at render time, and missing English
 * falls back to the legacy `i18nLabelKey` dictionary lookup.
 */
export interface FormFieldI18n {
  label?: string;
  placeholder?: string;
  help?: string;
}

export interface FormFieldOption {
  value: string;
  i18n?: Partial<Record<'en' | 'ru' | 'es', FormFieldI18n>>;
}

export interface FormField {
  id: string;
  type: 'shortText' | 'longText' | 'number' | 'email' | 'phone' | 'date' | 'select' | 'checkbox';
  required: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  options?: FormFieldOption[];
  /** Per-locale label overrides. Preferred source for new opportunities. */
  i18n?: Partial<Record<'en' | 'ru' | 'es', FormFieldI18n>>;
  /** Legacy dictionary-lookup key used by SwimRight's seed FORM row. */
  i18nLabelKey?: string;
  /** Conditional visibility — field is hidden + skipped from validation
   *  unless `answers[fieldId] === equals`. Target must be select/checkbox.
   */
  showIf?: { fieldId: string; equals: string | boolean | number };
}

export function isFormFieldVisible(
  field: FormField,
  answers: Record<string, unknown>,
): boolean {
  if (!field.showIf) return true;
  const { fieldId, equals } = field.showIf;
  const v = answers?.[fieldId];
  if (typeof equals === 'boolean') return v === equals || v === String(equals);
  if (typeof equals === 'number') return v === equals || Number(v) === equals;
  return String(v ?? '') === String(equals);
}

export interface OpportunityFormSchema {
  fields: FormField[];
}

export interface FetchStateResult {
  ok: boolean;
  /** True iff the request reached a real backend. */
  configured: boolean;
  opportunity?: OpportunityLiveState;
  /** Form schema for the application. Empty fields = no custom questions. */
  form?: OpportunityFormSchema;
  error?: string;
}

export interface SubmitApplicationResult {
  ok: boolean;
  configured: boolean;
  /** Server-assigned application reference (idempotency key). */
  id?: string;
  /** Present if the server detected a duplicate idempotency key. */
  duplicate?: boolean;
  /** Stable error token mapped to localized messages by the caller. */
  error?: string;
}

function baseUrl(): string {
  return (process.env.NEXT_PUBLIC_OPPORTUNITIES_API_URL || '').replace(/\/+$/, '');
}

function normalizePath(slug: string): string {
  // Strip trailing slash and ensure no leading slash before encode so the
  // final URL is `${base}/public/opportunities/${encoded}`.
  return encodeURIComponent(slug.replace(/^\/+|\/+$/g, ''));
}

/**
 * Fetch the live operational state of one opportunity (status, confirmed
 * placements, deadlines). Called on page mount to hydrate the baked
 * content with up-to-the-minute availability.
 *
 * Returns `configured: false` when the API URL env var is unset — the
 * caller must treat that as "cannot verify availability" and disable
 * the submit button per amendment §10.
 */
export async function fetchOpportunityState(slug: string): Promise<FetchStateResult> {
  const base = baseUrl();
  if (!base) return { ok: false, configured: false, error: 'service_unavailable' };
  try {
    const res = await fetch(`${base}/public/opportunities/${normalizePath(slug)}`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        error: res.status === 404 ? 'not_found' : `http_${res.status}`,
      };
    }
    const data = (await res.json()) as {
      opportunity?: OpportunityLiveState;
      form?: OpportunityFormSchema;
    };
    if (!data?.opportunity) {
      return { ok: false, configured: true, error: 'malformed_response' };
    }
    return {
      ok: true,
      configured: true,
      opportunity: data.opportunity,
      form: data.form && Array.isArray(data.form.fields) ? data.form : { fields: [] },
    };
  } catch {
    return { ok: false, configured: true, error: 'network_error' };
  }
}

export interface SubmitApplicationPayload {
  idempotencyKey: string;
  locale: string;
  hp: string; // honeypot
  parentFirstName: string;
  parentLastName: string;
  email: string;
  phone: string;
  preferredLanguage: string;
  county: string;
  zip: string;
  childAge?: number | '';
  opportunityAnswers: Record<string, string | number | boolean>;
  consentPrivacy: boolean;
  consentContact: boolean;
  consentShareWithProvider: boolean;
}

export async function submitApplication(
  slug: string,
  payload: SubmitApplicationPayload,
): Promise<SubmitApplicationResult> {
  const base = baseUrl();
  if (!base) return { ok: false, configured: false, error: 'service_unavailable' };

  const body = JSON.stringify(payload);
  if (body.length > MAX_BODY_BYTES) {
    return { ok: false, configured: true, error: 'payload_too_large' };
  }

  try {
    const res = await fetch(
      `${base}/public/opportunities/${normalizePath(slug)}/apply`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      },
    );
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      error?: string;
      duplicate?: boolean;
      status?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        error: data.error || `http_${res.status}`,
      };
    }
    return {
      ok: true,
      configured: true,
      id: data.id,
      duplicate: data.duplicate === true,
    };
  } catch {
    return { ok: false, configured: true, error: 'network_error' };
  }
}

// ─────────────────────── Story submission (PR-F) ───────────────────────

export interface InvitationContext {
  beneficiaryName: string;
  opportunitySlug: string | null;
  consentVersion: string;
}

export interface StorySubmissionPayload {
  hp: string;
  satisfaction: number;
  assistanceDescription: string;
  outcome: string;
  suggestions: string;
  testimonial: string;
  beneficiaryFirstName: string;
  pseudonym: string;
  consentPublishText: boolean;
  consentPublishName: boolean;
  consentPublishPhoto: boolean;
  isMinor: boolean;
  parentAuthorized: boolean;
}

export async function fetchInvitationContext(
  token: string,
): Promise<{ ok: boolean; configured: boolean; context?: InvitationContext; error?: string }> {
  const base = baseUrl();
  if (!base) return { ok: false, configured: false, error: 'service_unavailable' };
  try {
    const res = await fetch(`${base}/public/stories/invitation/${encodeURIComponent(token)}`, {
      method: 'GET',
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as InvitationContext & { error?: string };
    if (!res.ok) return { ok: false, configured: true, error: data.error || `http_${res.status}` };
    return { ok: true, configured: true, context: data };
  } catch {
    return { ok: false, configured: true, error: 'network_error' };
  }
}

export async function submitStory(
  token: string,
  payload: StorySubmissionPayload,
): Promise<{ ok: boolean; configured: boolean; id?: string; error?: string }> {
  const base = baseUrl();
  if (!base) return { ok: false, configured: false, error: 'service_unavailable' };
  try {
    const res = await fetch(`${base}/public/stories/submit/${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
    if (!res.ok) return { ok: false, configured: true, error: data.error || `http_${res.status}` };
    return { ok: true, configured: true, id: data.id };
  } catch {
    return { ok: false, configured: true, error: 'network_error' };
  }
}

export function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
