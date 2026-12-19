import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import { fetchInvitationContext, submitStory, type InvitationContext } from '../../lib/opportunities-client';
import { useDict, useLocale, interpolate } from '../../lib/i18n';

/**
 * Public story-submission page — reachable only via a tokenized URL
 * sent to the beneficiary in a BSUSA invitation email.
 *
 * The page carries sensitive beneficiary text + email-based identity,
 * so it's marked sensitive in `isSensitivePathname` (no GTM, referrer
 * stripped). Token lives in a query string so static export works.
 *
 * Form sections:
 *   1. Feedback (private — never published)
 *   2. Optional testimonial
 *   3. Publication consents — THREE checkboxes, all default UNCHECKED
 *      (spec §3 "All publication permissions must be unchecked by
 *      default"). Enabled only if a testimonial was written.
 *   4. Minor attestation — if beneficiary is under 18, parent/guardian
 *      must tick the authorization box and the backend disallows
 *      name/photo publication regardless of other inputs.
 *
 * Backend enforces all consent policy at write time — the UI defaults
 * are a UX aid, not a security boundary.
 */
export default function StorySubmitPage() {
  const dict = useDict();
  const locale = useLocale();
  const t = dict.pages.stories.submit;

  const [token, setToken] = useState<string | null>(null);
  const [ctx, setCtx] = useState<InvitationContext | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'invalid' | 'error' | 'done'>('loading');
  const [tokenError, setTokenError] = useState<string | null>(null);

  // Read token from ?t=... (static export doesn't support dynamic path
  // segments without pre-listing).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tk = (params.get('t') || '').trim();
    if (!tk) {
      setStatus('invalid');
      setTokenError('missing_token');
      return;
    }
    setToken(tk);
    (async () => {
      const res = await fetchInvitationContext(tk);
      if (!res.ok || !res.context) {
        setStatus('invalid');
        setTokenError(res.error || 'unknown');
        return;
      }
      setCtx(res.context);
      setStatus('ready');
    })();
  }, []);

  // Form state ─────────────────────────────────────────────────────────
  const [satisfaction, setSatisfaction] = useState<number>(0);
  const [assistanceDescription, setAssistanceDescription] = useState('');
  const [outcome, setOutcome] = useState('');
  const [suggestions, setSuggestions] = useState('');
  const [testimonial, setTestimonial] = useState('');
  const [beneficiaryFirstName, setBeneficiaryFirstName] = useState('');
  const [pseudonym, setPseudonym] = useState('');
  const [consentPublishText, setConsentPublishText] = useState(false);
  const [consentPublishName, setConsentPublishName] = useState(false);
  const [consentPublishPhoto, setConsentPublishPhoto] = useState(false);
  const [isMinor, setIsMinor] = useState(false);
  const [parentAuthorized, setParentAuthorized] = useState(false);
  const [hp, setHp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Policy: minor → name + photo consent locked false
  const canPublishName = !isMinor;
  const canPublishPhoto = !isMinor;
  const nameConsent = canPublishName ? consentPublishName : false;
  const photoConsent = canPublishPhoto ? consentPublishPhoto : false;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token || submitting) return;
    setSubmitError(null);

    if (satisfaction < 1) { setSubmitError(t.errorMissingSatisfaction); return; }
    if (!assistanceDescription.trim() && !outcome.trim()) {
      setSubmitError(t.errorMissingDescription);
      return;
    }
    if (isMinor && !parentAuthorized) {
      setSubmitError(t.errorMinorConsent);
      return;
    }

    setSubmitting(true);
    const res = await submitStory(token, {
      hp,
      satisfaction,
      assistanceDescription: assistanceDescription.trim(),
      outcome: outcome.trim(),
      suggestions: suggestions.trim(),
      testimonial: testimonial.trim(),
      beneficiaryFirstName: beneficiaryFirstName.trim(),
      pseudonym: pseudonym.trim(),
      consentPublishText: consentPublishText && !!testimonial.trim(),
      consentPublishName: nameConsent,
      consentPublishPhoto: photoConsent,
      isMinor,
      parentAuthorized,
    });
    setSubmitting(false);
    if (!res.ok) {
      setSubmitError(
        res.error === 'already_used' || res.error === 'revoked' || res.error === 'expired'
          ? t.errorInvitationExpired
          : res.error === 'network_error' ? t.errorNetwork
          : t.errorGeneric,
      );
      return;
    }
    setStatus('done');
  }

  const sectionCls = 'bg-white border border-line rounded-2xl p-6 md:p-8 flex flex-col gap-5';
  const labelCls = 'text-sm font-bold text-navy';

  if (status === 'loading') {
    return (
      <>
        <SeoHead pagePath="/stories/submit" title={t.metaTitle} description={t.metaDescription} noindex />
        <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} />
        <section><div className="container-page py-12 max-w-[720px]"><p className="text-slate inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />{t.loading}</p></div></section>
      </>
    );
  }

  if (status === 'invalid' || status === 'error') {
    return (
      <>
        <SeoHead pagePath="/stories/submit" title={t.metaTitle} description={t.metaDescription} noindex />
        <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} />
        <section>
          <div className="container-page py-12 max-w-[720px]">
            <div className="bg-[#fdecec] border border-red/30 rounded-2xl p-6 flex gap-3 items-start">
              <AlertCircle className="w-6 h-6 text-red shrink-0 mt-0.5" />
              <div className="flex flex-col gap-2">
                <h2 className="text-lg font-extrabold text-red">
                  {tokenError === 'expired' ? t.errorExpiredHeading
                   : tokenError === 'already_used' ? t.errorAlreadyUsedHeading
                   : tokenError === 'revoked' ? t.errorRevokedHeading
                   : t.errorInvalidHeading}
                </h2>
                <p className="text-[14px] text-navy/90">{t.errorInvalidBody}</p>
              </div>
            </div>
          </div>
        </section>
      </>
    );
  }

  if (status === 'done') {
    return (
      <>
        <SeoHead pagePath="/stories/submit" title={t.metaTitle} description={t.metaDescription} noindex />
        <PageHero eyebrow={t.heroEyebrow} title={t.doneHeading} />
        <section>
          <div className="container-page py-12 max-w-[720px]">
            <div className="bg-white border border-line rounded-2xl p-6 flex gap-3 items-start">
              <CheckCircle2 className="w-6 h-6 text-red shrink-0 mt-0.5" />
              <div className="flex flex-col gap-2">
                <h2 className="text-lg font-extrabold text-navy">{t.doneHeading}</h2>
                <p className="text-[14px] text-navy/90 leading-relaxed">{t.doneBody}</p>
              </div>
            </div>
          </div>
        </section>
      </>
    );
  }

  const greeting = ctx?.beneficiaryName
    ? interpolate(t.greeting, { name: ctx.beneficiaryName })
    : t.greetingAnonymous;

  return (
    <>
      <SeoHead pagePath="/stories/submit" title={t.metaTitle} description={t.metaDescription} noindex />
      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={greeting} />

      <section>
        <div className="container-page py-10 md:py-12 max-w-[760px]">
          <form onSubmit={onSubmit} className="flex flex-col gap-6">
            {/* Honeypot */}
            <input type="text" name="hp" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} aria-hidden="true" className="hidden" />

            <div className={sectionCls}>
              <h3 className="eyebrow text-red">{t.privateFeedbackHeading}</h3>
              <p className="text-[14px] text-slate leading-relaxed">{t.privateFeedbackBody}</p>

              <div className="flex flex-col gap-2">
                <label className={labelCls}>{t.satisfactionLabel}</label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setSatisfaction(n)}
                      className={`w-11 h-11 rounded-full border-2 font-extrabold text-lg transition-colors ${satisfaction >= n ? 'bg-red border-red text-white' : 'bg-white border-line text-slate hover:border-navy'}`}
                      aria-label={interpolate(t.satisfactionButtonAria, { n: String(n) })}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <div className="flex justify-between text-[11px] text-slate">
                  <span>{t.satisfactionLow}</span>
                  <span>{t.satisfactionHigh}</span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label htmlFor="desc" className={labelCls}>{t.assistanceDescriptionLabel}</label>
                <textarea id="desc" rows={3} maxLength={2000} className="input-field" placeholder={t.assistanceDescriptionPlaceholder} value={assistanceDescription} onChange={(e) => setAssistanceDescription(e.target.value)} />
              </div>

              <div className="flex flex-col gap-2">
                <label htmlFor="outcome" className={labelCls}>{t.outcomeLabel}</label>
                <textarea id="outcome" rows={3} maxLength={2000} className="input-field" placeholder={t.outcomePlaceholder} value={outcome} onChange={(e) => setOutcome(e.target.value)} />
              </div>

              <div className="flex flex-col gap-2">
                <label htmlFor="sugg" className={labelCls}>{t.suggestionsLabel}</label>
                <textarea id="sugg" rows={2} maxLength={2000} className="input-field" placeholder={t.suggestionsPlaceholder} value={suggestions} onChange={(e) => setSuggestions(e.target.value)} />
              </div>
            </div>

            <div className={sectionCls}>
              <h3 className="eyebrow text-red">{t.testimonialHeading}</h3>
              <p className="text-[14px] text-slate leading-relaxed">{t.testimonialBody}</p>

              <div className="flex flex-col gap-2">
                <label htmlFor="test" className={labelCls}>{t.testimonialLabel}</label>
                <textarea id="test" rows={4} maxLength={3000} className="input-field" placeholder={t.testimonialPlaceholder} value={testimonial} onChange={(e) => setTestimonial(e.target.value)} />
              </div>
            </div>

            <div className={sectionCls}>
              <h3 className="eyebrow text-red">{t.minorHeading}</h3>
              <label className="inline-flex items-start gap-3 text-ink">
                <input type="checkbox" className="mt-1" checked={isMinor} onChange={(e) => setIsMinor(e.target.checked)} />
                <span className="text-sm leading-[1.6]">{t.isMinorLabel}</span>
              </label>
              {isMinor && (
                <label className="inline-flex items-start gap-3 text-ink">
                  <input type="checkbox" className="mt-1" checked={parentAuthorized} onChange={(e) => setParentAuthorized(e.target.checked)} />
                  <span className="text-sm leading-[1.6]">{t.parentAuthorizedLabel}</span>
                </label>
              )}
              {isMinor && (
                <div className="rounded-lg bg-mist border border-line px-3 py-3 text-[13px] text-navy/90">
                  <strong>{t.minorPolicyHeading}:</strong> {t.minorPolicyBody}
                </div>
              )}
            </div>

            <div className={sectionCls}>
              <h3 className="eyebrow text-red">{t.consentHeading}</h3>
              <p className="text-[14px] text-slate leading-relaxed">{t.consentIntro}</p>

              <label className="inline-flex items-start gap-3 text-ink">
                <input type="checkbox" className="mt-1" checked={consentPublishText} onChange={(e) => setConsentPublishText(e.target.checked)} disabled={!testimonial.trim()} />
                <span className="text-sm leading-[1.6]">{t.consentTextLabel}</span>
              </label>

              <label className={`inline-flex items-start gap-3 ${canPublishName ? 'text-ink' : 'text-slate/60'}`}>
                <input type="checkbox" className="mt-1" checked={nameConsent} onChange={(e) => setConsentPublishName(e.target.checked)} disabled={!canPublishName} />
                <span className="text-sm leading-[1.6]">{t.consentNameLabel}{isMinor ? ` — ${t.consentLockedMinor}` : ''}</span>
              </label>

              {canPublishName && consentPublishName && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pl-6">
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">{t.firstNameLabel}</span>
                    <input type="text" maxLength={80} className="input-field" value={beneficiaryFirstName} onChange={(e) => setBeneficiaryFirstName(e.target.value)} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">{t.pseudonymLabel}</span>
                    <input type="text" maxLength={80} className="input-field" value={pseudonym} onChange={(e) => setPseudonym(e.target.value)} placeholder={t.pseudonymPlaceholder} />
                  </label>
                </div>
              )}

              <label className={`inline-flex items-start gap-3 ${canPublishPhoto ? 'text-ink' : 'text-slate/60'}`}>
                <input type="checkbox" className="mt-1" checked={photoConsent} onChange={(e) => setConsentPublishPhoto(e.target.checked)} disabled={!canPublishPhoto} />
                <span className="text-sm leading-[1.6]">{t.consentPhotoLabel}{isMinor ? ` — ${t.consentLockedMinor}` : ''}</span>
              </label>
              {photoConsent && (
                <p className="text-[12px] text-slate pl-6">{t.photoUploadDeferredNote}</p>
              )}

              <p className="text-[12px] text-slate pl-0 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{t.revocationNote}</span>
              </p>
            </div>

            {submitError && (
              <div className="rounded-lg bg-[#fdecec] border border-red/30 px-3 py-2 text-[13px] text-red flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <div>
              <button type="submit" disabled={submitting} className="btn-primary text-base py-3.5 disabled:opacity-60">
                {submitting ? <><Loader2 className="w-[18px] h-[18px] animate-spin" />{t.submitting}</> : t.submitButton}
              </button>
            </div>
          </form>
        </div>
      </section>
    </>
  );
}
