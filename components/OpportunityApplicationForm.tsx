import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import {
  submitApplication,
  makeIdempotencyKey,
  isFormFieldVisible,
  type OpportunityLiveState,
  type OpportunityFormSchema,
  type FormField,
} from '../lib/opportunities-client';
import { useDict, useLocale, useLocaleHref, interpolate, getDictionary, type Locale } from '../lib/i18n';
import {
  trackOpportunityApplicationStarted,
  trackOpportunityApplicationSubmitted,
} from '../lib/analytics';

/**
 * Opportunity-specific application form.
 *
 * Standard contact + consent fields are hardcoded (universal across
 * opportunities); the opportunity-specific questions are rendered
 * dynamically from the FORM schema returned by the public API. The
 * admin form builder writes this schema; here we render whatever it
 * emits, with a per-locale label fallback chain:
 *   field.i18n[locale].label → field.i18n.en.label →
 *   dict.opportunities.detail.form[field.i18nLabelKey] (legacy) →
 *   field.id.
 *
 * Reliability contract:
 *  - idempotencyKey is generated once per mount; retries use the same
 *    key so duplicate deliveries are no-ops.
 *  - `hp` honeypot renders hidden; a filled value silently 200s on the
 *    server.
 *  - Submit is disabled until the live availability fetch confirms
 *    `status ∈ {open, limited, waitlist}` AND `remainingAvailability > 0`
 *    (null remaining is accepted — unlimited / estimated). If live
 *    availability can't be verified, submit stays disabled (amendment §10).
 *  - PII fields are the minimum required to coordinate a referral;
 *    no medical documentation, SSN, or immigration doc IDs.
 *  - Backend server-side-validates `opportunityAnswers` against the
 *    same FORM schema, so an outdated client that sent stale fields
 *    still gets a stable error token back.
 */

interface Props {
  slug: string;
  live: OpportunityLiveState | null;
  liveError: string | null;
  providerDisplayName: string;
  form: OpportunityFormSchema | null;
  /**
   * Preview mode (admin-only). Renders the form exactly as the public
   * applicant sees it, but:
   *   - Bypasses the live-availability gate (preview works for draft /
   *     coming_soon / unpublished opportunities).
   *   - Short-circuits submit: no API call, no DDB write, no SES send,
   *     no analytics event. Shows the success panel with a clear
   *     "preview only — nothing was stored" note.
   *   - Suppresses the analytics started event on first focus.
   */
  previewMode?: boolean;
  /** Preview-only: override the locale instead of reading from router. */
  previewLocale?: Locale;
}

type AnswerValue = string | boolean;

interface FormState {
  parentFirstName: string;
  parentLastName: string;
  email: string;
  phone: string;
  preferredLanguage: string;
  county: string;
  zip: string;
  answers: Record<string, AnswerValue>;
  consentPrivacy: boolean;
  consentContact: boolean;
  consentShareWithProvider: boolean;
  hp: string;
}

const EMPTY: FormState = {
  parentFirstName: '',
  parentLastName: '',
  email: '',
  phone: '',
  preferredLanguage: 'English',
  county: '',
  zip: '',
  answers: {},
  consentPrivacy: false,
  consentContact: false,
  consentShareWithProvider: false,
  hp: '',
};

const labelCls = 'text-sm font-bold text-navy';
const sectionCls = 'bg-white border border-line rounded-2xl p-6 md:p-8 flex flex-col gap-5';

export default function OpportunityApplicationForm({
  slug,
  live,
  liveError,
  providerDisplayName,
  form,
  previewMode = false,
  previewLocale,
}: Props) {
  const routerDict = useDict();
  const routerLocale = useLocale();
  const dict = previewLocale ? getDictionary(previewLocale) : routerDict;
  const locale = previewLocale || routerLocale;
  const href = useLocaleHref();
  const t = dict.opportunities.detail.form;
  const s = dict.opportunities.detail.success;

  const [state, setState] = useState<FormState>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ ref: string; duplicate: boolean } | null>(null);
  const idempotencyKeyRef = useRef<string>('');
  if (!idempotencyKeyRef.current) idempotencyKeyRef.current = makeIdempotencyKey();
  const startedRef = useRef(false);

  // Fire the generic "application_started" event once, the first time
  // the user focuses any input. No field data, no slug — just the event
  // name, per the privacy policy. Suppressed in preview mode.
  function onFirstFocus() {
    if (previewMode || startedRef.current) return;
    startedRef.current = true;
    trackOpportunityApplicationStarted();
  }

  // Server-authoritative gating. The frontend's view of the opportunity
  // can lag reality by seconds — the backend also enforces this check,
  // so the UI gate is user-facing not security-critical. Preview mode
  // bypasses the gate so admins can see draft / coming-soon forms.
  const hasLiveError = !previewMode && (!!liveError || !live);
  const canApplyByStatus = previewMode || (live
    ? ['open', 'limited', 'waitlist'].includes(live.status)
    : false);
  const canApplyByCapacity = previewMode || (live
    ? live.remainingAvailability === null || live.remainingAvailability > 0
    : false);
  const canApply = canApplyByStatus && canApplyByCapacity;

  // If live state can't be verified, surface a reload-friendly error box
  // and keep the submit button disabled. Opportunity detail body still
  // renders above this component.
  if (hasLiveError) {
    return (
      <div className="bg-accent-tint/60 border border-accent/40 rounded-2xl p-6 md:p-7 flex gap-4 items-start">
        <AlertCircle className="w-6 h-6 text-navy shrink-0 mt-0.5" aria-hidden="true" />
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-extrabold text-navy">{t.unavailableHeading}</h2>
          <p className="text-[15px] leading-relaxed text-navy/90">
            {interpolate(t.unavailableBody, { email: 'info@betterstartusa.org' })}
          </p>
        </div>
      </div>
    );
  }

  if (!canApply && live) {
    const statusLabel =
      dict.opportunities.detail.statusLabels[live.status as keyof typeof dict.opportunities.detail.statusLabels] ||
      live.status;
    return (
      <div className="bg-mist border border-line rounded-2xl p-6 md:p-7 flex flex-col gap-3">
        <h2 className="text-xl font-extrabold text-navy">{t.statusBlockedHeading}</h2>
        <p className="text-[15px] leading-relaxed text-slate">
          {interpolate(t.statusBlockedBody, { status: statusLabel })}
        </p>
      </div>
    );
  }

  if (done) {
    return (
      <div className="bg-white border border-line rounded-2xl p-7 flex flex-col gap-4">
        <div className="flex gap-4 items-start">
          <CheckCircle2 className="w-8 h-8 text-red shrink-0" aria-hidden="true" />
          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-extrabold text-navy">{s.heading}</h2>
            <p className="text-[15px] leading-relaxed text-slate">{s.body}</p>
          </div>
        </div>
        <div className="bg-mist rounded-xl border border-line p-4 flex flex-col gap-1.5">
          <div className="text-[11px] uppercase tracking-wider font-bold text-slate/80">
            {s.referenceLabel}
          </div>
          <div className="text-[18px] font-extrabold text-navy font-mono tracking-tight">
            {done.ref}
          </div>
          {done.duplicate && (
            <div className="text-[12px] text-slate mt-1">{s.duplicateNote}</div>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="text-base font-extrabold text-navy">{s.nextStepsHeading}</h3>
          <p className="text-[14px] leading-relaxed text-slate">{s.nextStepsBody}</p>
          <p className="text-[13px] text-slate italic">{s.emailConfirmationNote}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href={href('/')} className="btn-outline">
            {s.backHomeLabel}
          </Link>
          <Link href={href('/opportunities')} className="btn-navy">
            {s.backOpportunitiesLabel}
          </Link>
        </div>
      </div>
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (state.hp) {
      // Honeypot filled. Server silently accepts; we show done pane too
      // so a bot has no signal to differentiate.
      setDone({ ref: 'accepted', duplicate: false });
      return;
    }
    if (!state.parentFirstName || !state.parentLastName || !state.email) {
      setError(t.errorNameEmail);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.email)) {
      setError(t.errorEmailInvalid);
      return;
    }
    if (!state.consentPrivacy) {
      setError(t.errorConsentPrivacy);
      return;
    }
    if (!state.consentContact) {
      setError(t.errorConsentContact);
      return;
    }

    // Required-field check driven by the schema. Mirrors the backend's
    // validateAnswersAgainstSchema so the applicant gets a tight
    // in-page error before a round-trip. Backend remains authoritative.
    // Hidden (conditional) fields are skipped — required-when-shown
    // must not block submission when the condition isn't met.
    const schemaFields = form?.fields ?? [];
    for (const field of schemaFields) {
      if (!field.required) continue;
      if (!isFormFieldVisible(field, state.answers)) continue;
      const v = state.answers[field.id];
      const isEmpty = v === undefined || v === null || v === '' || v === false;
      if (isEmpty) {
        setError(labelFor(field, locale, t) + ' — ' + t.errorGeneric);
        return;
      }
    }

    setSubmitting(true);
    // Preview-mode short-circuit: no network, no analytics, no record.
    if (previewMode) {
      setDone({ ref: 'preview-no-record-created', duplicate: false });
      setSubmitting(false);
      return;
    }
    try {
      // Serialize answers to the shape the backend expects. Numbers
      // come in as strings from <input type="number">, coerce them;
      // checkboxes come as booleans; everything else as strings.
      const serializedAnswers: Record<string, string | number | boolean> = {};
      for (const field of schemaFields) {
        // Hidden fields don't send a value — the record stays clean.
        if (!isFormFieldVisible(field, state.answers)) continue;
        const v = state.answers[field.id];
        if (v === undefined || v === '') continue;
        if (field.type === 'number') {
          const n = typeof v === 'number' ? v : Number(v);
          if (Number.isFinite(n)) serializedAnswers[field.id] = n;
        } else if (field.type === 'checkbox') {
          serializedAnswers[field.id] = v === true || v === 'true';
        } else if (typeof v === 'string') {
          serializedAnswers[field.id] = v.trim();
        }
      }
      const res = await submitApplication(slug, {
        idempotencyKey: idempotencyKeyRef.current,
        locale,
        hp: state.hp,
        parentFirstName: state.parentFirstName.trim(),
        parentLastName: state.parentLastName.trim(),
        email: state.email.trim(),
        phone: state.phone.trim(),
        preferredLanguage: state.preferredLanguage,
        county: state.county.trim(),
        zip: state.zip.trim(),
        opportunityAnswers: serializedAnswers,
        consentPrivacy: state.consentPrivacy,
        consentContact: state.consentContact,
        consentShareWithProvider: state.consentShareWithProvider,
      });
      if (!res.ok) {
        setError(
          res.error === 'network_error'
            ? t.errorNetwork
            : res.error === 'service_unavailable'
              ? t.errorService
              : res.error === 'applications_disabled'
                ? t.errorApplicationsDisabled
                : res.error === 'application_deadline_passed'
                  ? t.errorDeadlinePassed
                  : t.errorGeneric,
        );
        return;
      }
      // Duplicate deliveries (same idempotencyKey already stored) count
      // once from an analytics point of view too — the user only
      // intentionally submitted once.
      if (!res.duplicate) {
        trackOpportunityApplicationSubmitted();
      }
      setDone({ ref: res.id || 'unknown', duplicate: !!res.duplicate });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} onFocus={onFirstFocus} className="flex flex-col gap-6">
      {/* Honeypot — hidden from humans + assistive tech. Bots that
          auto-fill every field submit a value and get silently accepted
          on the backend. */}
      <input
        type="text"
        name="hp"
        tabIndex={-1}
        autoComplete="off"
        value={state.hp}
        onChange={(e) => setState({ ...state, hp: e.target.value })}
        aria-hidden="true"
        className="hidden"
      />

      <div className={sectionCls}>
        <div className="flex flex-col gap-1">
          <h2 className="text-[26px] font-extrabold tracking-tight text-navy">{t.heading}</h2>
          <p className="text-[15px] leading-relaxed text-slate">{t.intro}</p>
        </div>

        <h3 className="eyebrow text-red">{t.contactHeading}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="flex flex-col gap-2">
            <label htmlFor="parentFirstName" className={labelCls}>{t.parentFirstNameLabel}</label>
            <input id="parentFirstName" required maxLength={80} className="input-field"
              value={state.parentFirstName}
              onChange={(e) => setState({ ...state, parentFirstName: e.target.value })} />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="parentLastName" className={labelCls}>{t.parentLastNameLabel}</label>
            <input id="parentLastName" required maxLength={80} className="input-field"
              value={state.parentLastName}
              onChange={(e) => setState({ ...state, parentLastName: e.target.value })} />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="email" className={labelCls}>{t.emailLabel}</label>
            <input id="email" type="email" required maxLength={254} autoComplete="email" className="input-field"
              value={state.email}
              onChange={(e) => setState({ ...state, email: e.target.value })} />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="phone" className={labelCls}>
              {t.phoneLabel} <span className="text-slate font-normal">{t.phoneOptional}</span>
            </label>
            <input id="phone" type="tel" maxLength={40} autoComplete="tel" className="input-field"
              value={state.phone}
              onChange={(e) => setState({ ...state, phone: e.target.value })} />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="preferredLanguage" className={labelCls}>{t.preferredLanguageLabel}</label>
            <select id="preferredLanguage" className="input-field"
              value={state.preferredLanguage}
              onChange={(e) => setState({ ...state, preferredLanguage: e.target.value })}>
              <option value="English">{t.preferredLanguageEnglish}</option>
              <option value="Russian">{t.preferredLanguageRussian}</option>
              <option value="Spanish">{t.preferredLanguageSpanish}</option>
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="county" className={labelCls}>{t.countyLabel}</label>
            <input id="county" maxLength={80} className="input-field"
              placeholder={t.countyPlaceholder}
              value={state.county}
              onChange={(e) => setState({ ...state, county: e.target.value })} />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="zip" className={labelCls}>{t.zipLabel}</label>
            <input id="zip" maxLength={10} className="input-field" inputMode="numeric"
              value={state.zip}
              onChange={(e) => setState({ ...state, zip: e.target.value })} />
          </div>
        </div>
      </div>

      {form && form.fields.length > 0 && (() => {
        const visibleFields = form.fields.filter((f) => isFormFieldVisible(f, state.answers));
        if (visibleFields.length === 0) return null;
        return (
          <div className={sectionCls}>
            <h3 className="eyebrow text-red">{t.aboutChildHeading}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {visibleFields.map((field) => (
                <DynamicField
                  key={field.id}
                  field={field}
                  value={state.answers[field.id]}
                  onChange={(v) =>
                    setState((prev) => ({ ...prev, answers: { ...prev.answers, [field.id]: v } }))
                  }
                  locale={locale as 'en' | 'ru' | 'es'}
                  dictForm={t}
                  labelCls={labelCls}
                />
              ))}
            </div>
          </div>
        );
      })()}

      <div className={sectionCls}>
        <h3 className="eyebrow text-red">{t.consentsHeading}</h3>
        <label className="inline-flex items-start gap-3 text-ink">
          <input type="checkbox" className="mt-1" checked={state.consentPrivacy}
            onChange={(e) => setState({ ...state, consentPrivacy: e.target.checked })} />
          <span className="text-sm leading-[1.6]">
            {t.consentPrivacyPrefix}
            <Link href={href('/privacy')} className="font-bold text-navy underline decoration-red underline-offset-4">
              {t.consentPrivacyLink}
            </Link>
            {t.consentPrivacyAnd}
            <Link href={href('/terms')} className="font-bold text-navy underline decoration-red underline-offset-4">
              {t.consentTermsLink}
            </Link>
            {t.consentPrivacySuffix}
          </span>
        </label>
        <label className="inline-flex items-start gap-3 text-ink">
          <input type="checkbox" className="mt-1" checked={state.consentContact}
            onChange={(e) => setState({ ...state, consentContact: e.target.checked })} />
          <span className="text-sm leading-[1.6]">{t.consentContactBody}</span>
        </label>
        <label className="inline-flex items-start gap-3 text-ink">
          <input type="checkbox" className="mt-1" checked={state.consentShareWithProvider}
            onChange={(e) => setState({ ...state, consentShareWithProvider: e.target.checked })} />
          <span className="text-sm leading-[1.6]">
            {t.consentShareWithProviderBody.replace('SwimRight Academy Miami', providerDisplayName)}
          </span>
        </label>

        {error && (
          <div className="rounded-lg bg-[#fdecec] border border-red/30 px-3 py-2 text-[13px] text-red flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <button type="submit" disabled={submitting || !canApply}
          className="btn-primary text-base py-3.5 self-start disabled:opacity-60 disabled:cursor-not-allowed">
          {submitting ? (
            <>
              <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
              {t.submitting}
            </>
          ) : (
            t.submitButton
          )}
        </button>

        <p className="flex items-start gap-1.5 text-[11px] text-slate/80 leading-snug">
          <ShieldCheck className="w-[14px] h-[14px] shrink-0 mt-0.5" aria-hidden="true" />
          <span>{t.privacyNote}</span>
        </p>
      </div>
    </form>
  );
}

// ─────────────────────────── dynamic field renderer ───────────────────

type DictForm = Record<string, string>;

/**
 * Resolve a label for a form field: inline i18n preferred → English
 * fallback → legacy dict lookup via i18nLabelKey → field id. The chain
 * matches the backend's sanitizer order so a round-trip through admin
 * save never loses the displayed label.
 */
function labelFor(field: FormField, locale: string, dictForm: DictForm): string {
  const inLocale = field.i18n?.[locale as 'en' | 'ru' | 'es']?.label;
  if (inLocale) return inLocale;
  const inEn = field.i18n?.en?.label;
  if (inEn) return inEn;
  if (field.i18nLabelKey && dictForm[field.i18nLabelKey]) return dictForm[field.i18nLabelKey];
  return field.id;
}

function placeholderFor(field: FormField, locale: string, dictForm: DictForm): string {
  const inLocale = field.i18n?.[locale as 'en' | 'ru' | 'es']?.placeholder;
  if (inLocale) return inLocale;
  const inEn = field.i18n?.en?.placeholder;
  if (inEn) return inEn;
  // Legacy placeholder lookup pattern used by SwimRight's seed row.
  const legacy = field.i18nLabelKey?.replace(/Label$/, 'Placeholder');
  if (legacy && dictForm[legacy]) return dictForm[legacy];
  return '';
}

function helpFor(field: FormField, locale: string): string {
  return (
    field.i18n?.[locale as 'en' | 'ru' | 'es']?.help ||
    field.i18n?.en?.help ||
    ''
  );
}

function optionLabel(
  option: { value: string; i18n?: Partial<Record<'en' | 'ru' | 'es', { label?: string }>> },
  locale: string,
): string {
  return (
    option.i18n?.[locale as 'en' | 'ru' | 'es']?.label ||
    option.i18n?.en?.label ||
    option.value
  );
}

export function DynamicField({
  field,
  value,
  onChange,
  locale,
  dictForm,
  labelCls,
}: {
  field: FormField;
  value: string | boolean | undefined;
  onChange: (v: string | boolean) => void;
  locale: string;
  dictForm: DictForm;
  labelCls: string;
}) {
  const label = labelFor(field, locale, dictForm);
  const placeholder = placeholderFor(field, locale, dictForm);
  const help = helpFor(field, locale);
  const wrapperCls =
    field.type === 'longText' || field.type === 'select'
      ? 'flex flex-col gap-2 md:col-span-2'
      : 'flex flex-col gap-2';
  const fieldId = `f_${field.id}`;
  const requiredBadge = field.required ? (
    <span className="text-[11px] text-red font-semibold ml-1" aria-hidden="true">*</span>
  ) : null;
  const helpText = help ? (
    <span className="text-[12px] text-slate/80 leading-snug">{help}</span>
  ) : null;

  const strValue = typeof value === 'string' ? value : value === undefined ? '' : String(value);
  const boolValue = value === true || value === 'true';

  if (field.type === 'longText') {
    return (
      <div className={wrapperCls}>
        <label htmlFor={fieldId} className={labelCls}>
          {label}
          {requiredBadge}
        </label>
        <textarea
          id={fieldId}
          rows={3}
          maxLength={field.maxLength || 1000}
          required={field.required}
          placeholder={placeholder}
          className="input-field"
          value={strValue}
          onChange={(e) => onChange(e.target.value)}
        />
        {helpText}
      </div>
    );
  }

  if (field.type === 'number') {
    return (
      <div className={wrapperCls}>
        <label htmlFor={fieldId} className={labelCls}>
          {label}
          {requiredBadge}
        </label>
        <input
          id={fieldId}
          type="number"
          required={field.required}
          min={field.min}
          max={field.max}
          placeholder={placeholder}
          className="input-field"
          inputMode="numeric"
          value={strValue}
          onChange={(e) => onChange(e.target.value)}
        />
        {helpText}
      </div>
    );
  }

  if (field.type === 'email') {
    return (
      <div className={wrapperCls}>
        <label htmlFor={fieldId} className={labelCls}>
          {label}
          {requiredBadge}
        </label>
        <input
          id={fieldId}
          type="email"
          required={field.required}
          placeholder={placeholder}
          className="input-field"
          value={strValue}
          onChange={(e) => onChange(e.target.value)}
        />
        {helpText}
      </div>
    );
  }

  if (field.type === 'phone') {
    return (
      <div className={wrapperCls}>
        <label htmlFor={fieldId} className={labelCls}>
          {label}
          {requiredBadge}
        </label>
        <input
          id={fieldId}
          type="tel"
          required={field.required}
          placeholder={placeholder}
          className="input-field"
          value={strValue}
          onChange={(e) => onChange(e.target.value)}
        />
        {helpText}
      </div>
    );
  }

  if (field.type === 'date') {
    return (
      <div className={wrapperCls}>
        <label htmlFor={fieldId} className={labelCls}>
          {label}
          {requiredBadge}
        </label>
        <input
          id={fieldId}
          type="date"
          required={field.required}
          className="input-field"
          value={strValue}
          onChange={(e) => onChange(e.target.value)}
        />
        {helpText}
      </div>
    );
  }

  if (field.type === 'select') {
    return (
      <div className={wrapperCls}>
        <label htmlFor={fieldId} className={labelCls}>
          {label}
          {requiredBadge}
        </label>
        <select
          id={fieldId}
          required={field.required}
          className="input-field"
          value={strValue}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">—</option>
          {(field.options || []).map((opt) => (
            <option key={opt.value} value={opt.value}>
              {optionLabel(opt, locale)}
            </option>
          ))}
        </select>
        {helpText}
      </div>
    );
  }

  if (field.type === 'checkbox') {
    return (
      <div className={wrapperCls}>
        <label className="inline-flex items-start gap-3 text-ink">
          <input
            id={fieldId}
            type="checkbox"
            className="mt-1"
            checked={boolValue}
            onChange={(e) => onChange(e.target.checked)}
          />
          <span className="text-sm leading-[1.6]">
            {label}
            {requiredBadge}
          </span>
        </label>
        {helpText}
      </div>
    );
  }

  // shortText + fallback
  return (
    <div className={wrapperCls}>
      <label htmlFor={fieldId} className={labelCls}>
        {label}
        {requiredBadge}
      </label>
      <input
        id={fieldId}
        type="text"
        required={field.required}
        maxLength={field.maxLength || 120}
        placeholder={placeholder}
        className="input-field"
        value={strValue}
        onChange={(e) => onChange(e.target.value)}
      />
      {helpText}
    </div>
  );
}
