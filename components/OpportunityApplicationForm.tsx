import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import {
  submitApplication,
  makeIdempotencyKey,
  type OpportunityLiveState,
} from '../lib/opportunities-client';
import { useDict, useLocale, useLocaleHref, interpolate } from '../lib/i18n';
import {
  trackOpportunityApplicationStarted,
  trackOpportunityApplicationSubmitted,
} from '../lib/analytics';

/**
 * Opportunity-specific application form.
 *
 * Shape is intentionally pinned to the SwimRight schema (parent contact,
 * child age, swimming experience, preferred schedule, accommodation
 * notes) — Phase 1 ships a single opportunity. When Phase 2 adds more
 * opportunities with different field sets, this component will read the
 * schema from the `FORM` DDB record and render dynamically. For now the
 * schema is baked here so the markup stays reviewable.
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
 */

interface Props {
  slug: string;
  live: OpportunityLiveState | null;
  liveError: string | null;
  providerDisplayName: string;
}

interface FormState {
  parentFirstName: string;
  parentLastName: string;
  email: string;
  phone: string;
  preferredLanguage: string;
  county: string;
  zip: string;
  childAge: string;
  swimmingExperience: string;
  preferredSchedule: string;
  accommodationNotes: string;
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
  childAge: '',
  swimmingExperience: '',
  preferredSchedule: '',
  accommodationNotes: '',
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
}: Props) {
  const dict = useDict();
  const locale = useLocale();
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
  // name, per the privacy policy.
  function onFirstFocus() {
    if (startedRef.current) return;
    startedRef.current = true;
    trackOpportunityApplicationStarted();
  }

  // Server-authoritative gating. The frontend's view of the opportunity
  // can lag reality by seconds — the backend also enforces this check,
  // so the UI gate is user-facing not security-critical.
  const hasLiveError = !!liveError || !live;
  const canApplyByStatus = live
    ? ['open', 'limited', 'waitlist'].includes(live.status)
    : false;
  const canApplyByCapacity = live
    ? live.remainingAvailability === null || live.remainingAvailability > 0
    : false;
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

    setSubmitting(true);
    try {
      const childAge = state.childAge ? parseInt(state.childAge, 10) : undefined;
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
        childAge: typeof childAge === 'number' && Number.isFinite(childAge) ? childAge : '',
        opportunityAnswers: {
          swimmingExperience: state.swimmingExperience.trim(),
          preferredSchedule: state.preferredSchedule.trim(),
          accommodationNotes: state.accommodationNotes.trim(),
        },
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

      <div className={sectionCls}>
        <h3 className="eyebrow text-red">{t.aboutChildHeading}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="flex flex-col gap-2">
            <label htmlFor="childAge" className={labelCls}>{t.childAgeLabel}</label>
            <input id="childAge" type="number" min={0} max={18} className="input-field"
              inputMode="numeric"
              value={state.childAge}
              onChange={(e) => setState({ ...state, childAge: e.target.value })} />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="swimmingExperience" className={labelCls}>{t.swimmingExperienceLabel}</label>
            <input id="swimmingExperience" maxLength={500} className="input-field"
              placeholder={t.swimmingExperiencePlaceholder}
              value={state.swimmingExperience}
              onChange={(e) => setState({ ...state, swimmingExperience: e.target.value })} />
          </div>
          <div className="flex flex-col gap-2 md:col-span-2">
            <label htmlFor="preferredSchedule" className={labelCls}>{t.preferredScheduleLabel}</label>
            <input id="preferredSchedule" maxLength={500} className="input-field"
              placeholder={t.preferredSchedulePlaceholder}
              value={state.preferredSchedule}
              onChange={(e) => setState({ ...state, preferredSchedule: e.target.value })} />
          </div>
          <div className="flex flex-col gap-2 md:col-span-2">
            <label htmlFor="accommodationNotes" className={labelCls}>{t.accommodationNotesLabel}</label>
            <textarea id="accommodationNotes" rows={3} maxLength={500} className="input-field"
              placeholder={t.accommodationNotesPlaceholder}
              value={state.accommodationNotes}
              onChange={(e) => setState({ ...state, accommodationNotes: e.target.value })} />
          </div>
        </div>
      </div>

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
