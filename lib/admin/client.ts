/**
 * Admin API client. All requests attach `Authorization: Bearer <id_token>`
 * where the token is a Google-issued ID token verified by the backend's
 * authorizer Lambda.
 *
 * Token is stored in memory only (never localStorage / sessionStorage /
 * cookie) per the privacy posture defined in
 * [infra/community-opportunities-plan.md §4](../../infra/community-opportunities-plan.md).
 * A page refresh re-triggers the Google Identity Services prompt.
 */

const BASE = (process.env.NEXT_PUBLIC_OPPORTUNITIES_API_URL || '').replace(/\/+$/, '');

export interface AdminError {
  status: number;
  error: string;
  message?: string;
}

interface Authed {
  getIdToken: () => string | null;
  /** Called when the backend returns 401 or 403 so the UI can bounce to sign-in. */
  onUnauthorized: () => void;
}

async function request<T>(
  authed: Authed,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  if (!BASE) throw { status: 0, error: 'service_unavailable' } as AdminError;
  const token = authed.getIdToken();
  if (!token) {
    authed.onUnauthorized();
    throw { status: 401, error: 'no_token' } as AdminError;
  }
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    // Network-level failure — DNS error, CORS preflight rejection,
    // offline, request aborted. `fetch` throws a bare TypeError here
    // with no .error field, so surface a stable token for the UI.
    throw {
      status: 0,
      error: 'network_error',
      message: (e as Error)?.message,
    } as AdminError;
  }
  if (res.status === 401 || res.status === 403) {
    authed.onUnauthorized();
    throw { status: res.status, error: 'unauthorized' } as AdminError;
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & Record<string, unknown>;
  if (!res.ok) {
    throw {
      status: res.status,
      error: data.error || `http_${res.status}`,
      message: typeof data.message === 'string' ? data.message : undefined,
    } as AdminError;
  }
  return data as T;
}

// ─────────────────────────── Opportunities ─────────────────────────

export interface AdminOpportunityMeta {
  pk: string;
  sk: string;
  status: string;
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
  maxCapacity: number | null;
  confirmedPlacements: number;
  serviceStart: string | null;
  serviceEnd: string | null;
  applicationDeadline?: string | null;
  internalNotes?: string;
  createdAt: string;
  updatedAt: string;
  lastAvailabilityUpdate?: string;
}

export function listOpportunities(a: Authed) {
  return request<{ items: AdminOpportunityMeta[] }>(a, 'GET', '/admin/opportunities');
}

export function getOpportunity(a: Authed, slug: string) {
  return request<{ items: Array<AdminOpportunityMeta | Record<string, unknown>> }>(
    a,
    'GET',
    `/admin/opportunities/${encodeURIComponent(slug)}`,
  );
}

export function patchOpportunity(
  a: Authed,
  slug: string,
  body: { meta?: Partial<AdminOpportunityMeta>; i18n?: Record<string, Record<string, unknown>> },
) {
  return request<{ ok: true }>(a, 'PATCH', `/admin/opportunities/${encodeURIComponent(slug)}`, body);
}

export function setOpportunityStatus(
  a: Authed,
  slug: string,
  verb: 'publish' | 'unpublish' | 'archive',
  status?: string,
) {
  return request<{
    ok: true;
    status: string;
    /** True iff the backend's auto-fired GH repository_dispatch succeeded. */
    rebuildTriggered: boolean;
    /** Stable error token when rebuildTriggered is false — map to UI help. */
    rebuildError?: string;
    /** True iff the admin UI should offer the manual Retry rebuild button. */
    rebuildRetryable?: boolean;
  }>(
    a,
    'POST',
    `/admin/opportunities/${encodeURIComponent(slug)}/${verb}`,
    status ? { status } : {},
  );
}

export type PublicationState =
  | 'no_runs'
  | 'in_progress'
  | 'published'
  | 'published_propagating'
  | 'failed'
  | 'unknown';

export interface PublicationStatusResponse {
  state: PublicationState;
  /** HEAD request to the public URL — 200 means the page loads. */
  publicUrlStatus: number | null;
  run?: {
    id: number;
    status: string | null;
    conclusion: string | null;
    startedAt?: string;
    updatedAt?: string;
    htmlUrl?: string;
  };
  reason?: string;
}

export function getPublicationStatus(a: Authed, slug: string) {
  return request<PublicationStatusResponse>(
    a,
    'GET',
    `/admin/opportunities/${encodeURIComponent(slug)}/publication-status`,
  );
}

// ─────────────────────────── Applications ──────────────────────────

export interface AdminApplication {
  pk: string;
  opportunitySlug: string;
  createdAt: string;
  currentStatus: string;
  statusHistory?: Array<{ status: string; at: string; byEmail: string; note?: string; preexistingPlacement?: boolean; source?: string }>;
  applicant: {
    parentFirstName: string;
    parentLastName: string;
    email: string;
    phone?: string;
    preferredLanguage?: string;
    county?: string;
    zip?: string;
  };
  opportunityAnswers?: Record<string, string | number | boolean>;
  consents?: {
    privacy: boolean;
    contactByFoundation: boolean;
    shareWithProvider: boolean;
    at?: string;
    source?: string;
    attestedByAdmin?: string;
  };
  locale?: string;
  createdByAdmin?: boolean;
  createdByAdminEmail?: string;
  preexistingPlacement?: boolean;
  placementConfirmedAt?: string;
  placementCancelledAt?: string;
  internalNotes?: Array<{ at: string; byEmail: string; note: string }>;
  /**
   * Snapshot of the opportunity's FORM schema as it was at the moment
   * this application was submitted. Used by the admin viewer to render
   * historic answers with their ORIGINAL question labels + option
   * values — remains correct even if the schema is later renamed or
   * fields are removed. Legacy applications (pre-snapshot) may omit
   * this; the viewer falls back to the live FORM in that case.
   */
  formSchemaSnapshot?: {
    fields: AdminFormField[];
    capturedAt: string;
    sourceUpdatedAt?: string | null;
  };
}

export function listApplications(a: Authed) {
  return request<{ items: AdminApplication[] }>(a, 'GET', '/admin/applications');
}

export function getApplication(a: Authed, id: string) {
  return request<{ item: AdminApplication }>(
    a,
    'GET',
    `/admin/applications/${encodeURIComponent(id)}`,
  );
}

export function createApplication(
  a: Authed,
  body: {
    opportunitySlug: string;
    parentFirstName: string;
    parentLastName: string;
    email: string;
    phone: string;
    preferredLanguage: string;
    county: string;
    zip: string;
    opportunityAnswers: Record<string, string | number | boolean>;
    consentShareWithProvider: boolean;
    locale: string;
    markAsPreexisting: boolean;
    /**
     * When markAsPreexisting is true, one of:
     *   'referred_to_partner' | 'assessment_scheduled' | 'placement_confirmed'
     * Default (if omitted): 'referred_to_partner'. Ignored when
     * markAsPreexisting is false — those always start in 'submitted'.
     */
    initialStatus?: 'referred_to_partner' | 'assessment_scheduled' | 'placement_confirmed';
    note?: string;
  },
) {
  return request<{ id: string; status: string; preexisting: boolean }>(
    a,
    'POST',
    '/admin/applications',
    body,
  );
}

export function updateApplicationStatus(
  a: Authed,
  id: string,
  body: { fromStatus: string; status: string; note?: string },
) {
  return request<{ ok: true }>(
    a,
    'PATCH',
    `/admin/applications/${encodeURIComponent(id)}/status`,
    body,
  );
}

export function confirmPlacement(
  a: Authed,
  id: string,
  body: { note?: string; skipCapacityIncrement?: boolean },
) {
  return request<{ ok: true; preexisting?: boolean }>(
    a,
    'POST',
    `/admin/applications/${encodeURIComponent(id)}/placements/confirm`,
    body,
  );
}

export function cancelPlacement(
  a: Authed,
  id: string,
  body: { newStatus?: string; note?: string },
) {
  return request<{ ok: true; wasPreexisting?: boolean }>(
    a,
    'POST',
    `/admin/applications/${encodeURIComponent(id)}/placements/cancel`,
    body,
  );
}

export function addApplicationNote(a: Authed, id: string, note: string) {
  return request<{ ok: true }>(
    a,
    'POST',
    `/admin/applications/${encodeURIComponent(id)}/notes`,
    { note },
  );
}

export function referApplication(a: Authed, id: string, note?: string) {
  return request<{ ok: true }>(
    a,
    'POST',
    `/admin/applications/${encodeURIComponent(id)}/refer`,
    { note },
  );
}

export function patchApplicant(
  a: Authed,
  id: string,
  body: {
    applicant?: Partial<AdminApplication['applicant']>;
    opportunityAnswers?: Record<string, string | number | boolean>;
    reason?: string;
  },
) {
  return request<{ ok: true; changed: string[] }>(
    a,
    'PATCH',
    `/admin/applications/${encodeURIComponent(id)}/applicant`,
    body,
  );
}

export function deleteApplication(a: Authed, id: string) {
  return request<{ ok: true; capacityRestored: boolean; wasPreexisting: boolean }>(
    a,
    'DELETE',
    `/admin/applications/${encodeURIComponent(id)}`,
    { confirm: 'delete' },
  );
}

export function anonymizeApplication(a: Authed, id: string, reason: string) {
  return request<{ ok: true }>(
    a,
    'POST',
    `/admin/applications/${encodeURIComponent(id)}/anonymize`,
    { confirm: 'anonymize', reason },
  );
}

export function rebuildOpportunity(a: Authed, slug: string) {
  return request<{ ok: true }>(
    a,
    'POST',
    `/admin/opportunities/${encodeURIComponent(slug)}/rebuild`,
    {},
  );
}

// ─────────────────────────── Form builder ──────────────────────────

export interface AdminFormFieldI18n {
  label?: string;
  placeholder?: string;
  help?: string;
}

export interface AdminFormFieldOption {
  value: string;
  i18n?: Partial<Record<'en' | 'ru' | 'es', AdminFormFieldI18n>>;
}

export type AdminFormFieldType =
  | 'shortText'
  | 'longText'
  | 'number'
  | 'email'
  | 'phone'
  | 'date'
  | 'select'
  | 'checkbox';

export interface AdminFormField {
  id: string;
  type: AdminFormFieldType;
  required: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  options?: AdminFormFieldOption[];
  i18n?: Partial<Record<'en' | 'ru' | 'es', AdminFormFieldI18n>>;
  i18nLabelKey?: string;
  /**
   * Conditional visibility. When set, the field is only shown + required
   * when `answers[fieldId] === equals`. Target must be a 'select' or
   * 'checkbox' field; backend sanitizer drops invalid references + cycles.
   */
  showIf?: { fieldId: string; equals: string | boolean | number };
}

export function getOpportunityForm(a: Authed, slug: string) {
  return request<{ fields: AdminFormField[]; updatedAt: string | null }>(
    a,
    'GET',
    `/admin/opportunities/${encodeURIComponent(slug)}/form`,
  );
}

export function patchOpportunityForm(a: Authed, slug: string, fields: AdminFormField[]) {
  return request<{ ok: true; fields: AdminFormField[]; droppedCount: number }>(
    a,
    'PATCH',
    `/admin/opportunities/${encodeURIComponent(slug)}/form`,
    { fields },
  );
}

export function deleteOpportunity(a: Authed, slug: string) {
  return request<{
    ok: true;
    deletedRowCount: number;
    rebuildTriggered: boolean;
    rebuildError?: string;
    rebuildRetryable?: boolean;
  }>(
    a,
    'DELETE',
    `/admin/opportunities/${encodeURIComponent(slug)}`,
    { confirm: 'delete' },
  );
}

export function createOpportunity(
  a: Authed,
  body: {
    slug: string;
    status?: string;
    category?: string;
    providerId?: string;
    providerWebsite?: string;
    serviceLocation?: string;
    countiesServed?: string[];
    languagesAvailable?: string[];
    cost?: string;
    capacityType?: string;
    capacityMin?: number | null;
    capacityMax?: number | null;
    maxCapacity?: number | null;
    serviceStart?: string | null;
    serviceEnd?: string | null;
    applicationDeadline?: string | null;
    internalNotes?: string;
  },
) {
  return request<{ slug: string; item: AdminOpportunityMeta }>(a, 'POST', '/admin/opportunities', body);
}

// ─────────────────────────────── Partners ──────────────────────────

export interface AdminPartner {
  pk: string;
  sk: string;
  legalName: string;
  primaryContactEmail?: string;
  primaryContactName?: string;
  website?: string;
  logoUrl?: string;
  partnershipStatus?: string;
  resourceType?: 'partner' | 'resource';
  categories?: string[];
  counties?: string[];
  languages?: string[];
  published?: boolean;
  displayOrder?: number;
  internalNotes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminPartnerI18n {
  shortDescription?: string;
}

export function listPartners(a: Authed) {
  // Returns BOTH META + I18N rows for all partners. UI groups by pk.
  return request<{ items: Array<AdminPartner | Record<string, unknown>> }>(
    a,
    'GET',
    '/admin/partners',
  );
}

export function getPartner(a: Authed, id: string) {
  return request<{ items: Array<AdminPartner | Record<string, unknown>> }>(
    a,
    'GET',
    `/admin/partners/${encodeURIComponent(id)}`,
  );
}

export function createPartner(
  a: Authed,
  body: {
    id: string;
    legalName: string;
    resourceType: 'partner' | 'resource';
    website?: string;
    logoUrl?: string;
    categories?: string[];
    counties?: string[];
    languages?: string[];
    published?: boolean;
    displayOrder?: number;
    i18n?: Partial<Record<'en' | 'ru' | 'es', AdminPartnerI18n>>;
  },
) {
  return request<{ id: string; item: AdminPartner }>(
    a,
    'POST',
    '/admin/partners',
    body,
  );
}

export function patchPartner(
  a: Authed,
  id: string,
  body: {
    meta?: Partial<AdminPartner>;
    i18n?: Partial<Record<'en' | 'ru' | 'es', AdminPartnerI18n>>;
  },
) {
  return request<{ ok: true }>(
    a,
    'PATCH',
    `/admin/partners/${encodeURIComponent(id)}`,
    body,
  );
}

export function deletePartner(a: Authed, id: string) {
  return request<{ ok: true; deletedRowCount: number }>(
    a,
    'DELETE',
    `/admin/partners/${encodeURIComponent(id)}`,
    { confirm: 'delete' },
  );
}

// ─────────────────────────────── Audit ─────────────────────────────

export interface AuditEntry {
  pk: string;
  sk: string;
  actorEmailHash: string;
  action: string;
  resourceType: string;
  resourceId: string;
  outcome: 'success' | 'failure';
  errorCode?: string;
  ipHash?: string;
  ttl?: number;
}

export function listAudit(a: Authed) {
  return request<{ items: AuditEntry[] }>(a, 'GET', '/admin/audit');
}

// ─────────────────────────── Stories (PR-F) ────────────────────────

export interface AdminStoryInvitation {
  pk: string;
  beneficiaryEmail: string;
  beneficiaryName: string;
  opportunitySlug?: string | null;
  applicationId?: string | null;
  locale?: 'en' | 'ru' | 'es';
  scope?: 'general' | 'opportunity' | 'application';
  sentBy: string;
  sentAt: string;
  expiresAt: string;
  usedAt?: string;
  storyId?: string;
  revokedAt?: string;
  revokedBy?: string;
  consentVersion?: string;
}

export interface AdminStory {
  pk: string;
  sk: string;
  satisfaction?: number;
  assistanceDescription?: string;
  outcome?: string;
  suggestions?: string;
  testimonial?: string;
  beneficiaryFirstName?: string;
  pseudonym?: string;
  beneficiaryEmail?: string;
  opportunitySlug?: string | null;
  applicationId?: string | null;
  isMinor?: boolean;
  parentAuthorized?: boolean;
  consentPublishText?: boolean;
  consentPublishName?: boolean;
  consentPublishPhoto?: boolean;
  publicationStatus: 'draft' | 'published' | 'revoked' | 'anonymized';
  publicationScope?: { text?: boolean; name?: boolean; photo?: boolean };
  featured?: 'yes' | 'no';
  featuredOrder?: number;
  adminNotes?: string;
  consentVersion?: string;
  consentCapturedAt?: string;
  submittedAt?: string;
  publishedAt?: string;
  unpublishedAt?: string;
  revokedAt?: string;
  anonymizedAt?: string;
  updatedAt?: string;
  revocationLog?: Array<{ at: string; by: string; reason?: string; scope?: unknown }>;
  publicPhotoUrl?: string;
}

export function createStoryInvitation(
  a: Authed,
  body: {
    beneficiaryEmail: string;
    beneficiaryName: string;
    opportunitySlug?: string;
    applicationId?: string;
    locale?: 'en' | 'ru' | 'es';
    scope?: 'general' | 'opportunity' | 'application';
  },
) {
  return request<{ token: string; emailSent: boolean; emailError?: string; expiresAt: string }>(
    a,
    'POST',
    '/admin/stories/invitations',
    body,
  );
}

export function listStoryInvitations(a: Authed) {
  return request<{ items: AdminStoryInvitation[] }>(a, 'GET', '/admin/stories/invitations');
}

export function revokeStoryInvitation(a: Authed, token: string) {
  return request<{ ok: true }>(a, 'DELETE', `/admin/stories/invitations/${encodeURIComponent(token)}`);
}

export function listStories(a: Authed) {
  return request<{ items: AdminStory[] }>(a, 'GET', '/admin/stories');
}

export function getStory(a: Authed, id: string) {
  return request<{ items: Array<AdminStory | Record<string, unknown>> }>(
    a,
    'GET',
    `/admin/stories/${encodeURIComponent(id)}`,
  );
}

export function patchStory(
  a: Authed,
  id: string,
  body: {
    meta?: Partial<AdminStory>;
    i18n?: Partial<Record<'en' | 'ru' | 'es', { displayTitle?: string; displayBody?: string; displayAttribution?: string }>>;
  },
) {
  return request<{ ok: true }>(a, 'PATCH', `/admin/stories/${encodeURIComponent(id)}`, body);
}

export function storyAction(
  a: Authed,
  id: string,
  verb: 'publish' | 'unpublish' | 'revoke' | 'feature' | 'unfeature' | 'anonymize',
  body?: Record<string, unknown>,
) {
  return request<{ ok: true }>(a, 'POST', `/admin/stories/${encodeURIComponent(id)}/${verb}`, body || {});
}

export function deleteStory(a: Authed, id: string) {
  return request<{ ok: true }>(a, 'DELETE', `/admin/stories/${encodeURIComponent(id)}`, { confirm: 'delete' });
}

export function uploadStoryPhoto(
  a: Authed,
  id: string,
  body: { photoBase64: string; contentType: string; filename: string },
) {
  return request<{ ok: true; publicUrl: string }>(
    a,
    'POST',
    `/admin/stories/${encodeURIComponent(id)}/photo`,
    body,
  );
}

export function deleteStoryPhoto(a: Authed, id: string) {
  return request<{ ok: true }>(a, 'DELETE', `/admin/stories/${encodeURIComponent(id)}/photo`);
}

// ─────────────────────────── Impact (PR-G) ─────────────────────────

export interface ComputedImpactMetrics {
  applicationsReceived: number;
  uniqueFamiliesSupported: number;
  referralsMade: number;
  placementsConfirmed: number;
  completedAssistance: number;
  activeOpportunities: number;
  activePartners: number;
}

export interface AdminManualMetric {
  pk: string;
  sk: string;
  slug: string;
  metricKey?: string;
  value: number | string | null;
  unit?: string;
  source?: string;
  reportingPeriodStart?: string;
  reportingPeriodEnd?: string;
  attestedBy?: string;
  verifiedAt?: string;
  internalExplanation?: string;
  publicVisible: boolean;
  displayOrder?: number;
}

export function getComputedImpact(a: Authed) {
  return request<{ computedAt: string; metrics: ComputedImpactMetrics }>(
    a,
    'GET',
    '/admin/impact/computed',
  );
}

export function listManualMetrics(a: Authed) {
  return request<{ items: AdminManualMetric[]; i18n: Array<Record<string, unknown>> }>(
    a,
    'GET',
    '/admin/impact/manual',
  );
}

export function createManualMetric(
  a: Authed,
  body: {
    slug: string;
    value: number | string | null;
    unit?: string;
    source?: string;
    reportingPeriodStart?: string;
    reportingPeriodEnd?: string;
    attestedBy?: string;
    verifiedAt?: string;
    internalExplanation?: string;
    publicVisible?: boolean;
    displayOrder?: number;
    i18n?: Partial<Record<'en' | 'ru' | 'es', { label?: string; context?: string }>>;
  },
) {
  return request<{ slug: string; item: AdminManualMetric }>(a, 'POST', '/admin/impact/manual', body);
}

export function patchManualMetric(
  a: Authed,
  slug: string,
  body: {
    meta?: Partial<AdminManualMetric>;
    i18n?: Partial<Record<'en' | 'ru' | 'es', { label?: string; context?: string }>>;
  },
) {
  return request<{ ok: true }>(a, 'PATCH', `/admin/impact/manual/${encodeURIComponent(slug)}`, body);
}

export function deleteManualMetric(a: Authed, slug: string) {
  return request<{ ok: true }>(a, 'DELETE', `/admin/impact/manual/${encodeURIComponent(slug)}`);
}
