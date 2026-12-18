import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import PageHero from '../PageHero';
import PartnersDirectory from '../PartnersDirectory';
import SeoHead from '../SeoHead';
import { submitForm } from '../../lib/submissions';
import { trackMajorGiftInquirySubmitted, trackPartnerInquiry } from '../../lib/analytics';
import { useDict, useLocale, useLocaleHref } from '../../lib/i18n';

interface PartnerFormState {
  organization: string;
  contactName: string;
  roleTitle: string;
  email: string;
  phone: string;
  website: string;
  category: string;
  interest: string;
  relationship: string;
  sponsorshipInterest: boolean;
  sponsorshipRange: string;
  sponsorshipTiming: string;
  sponsorshipRestricted: string;
  about: string;
  consentPrivacy: boolean;
  consentContact: boolean;
  hp: string;
  idempotencyKey: string;
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const EMPTY: PartnerFormState = {
  organization: '',
  contactName: '',
  roleTitle: '',
  email: '',
  phone: '',
  website: '',
  category: '',
  interest: '',
  relationship: '',
  sponsorshipInterest: false,
  sponsorshipRange: '',
  sponsorshipTiming: '',
  sponsorshipRestricted: '',
  about: '',
  consentPrivacy: false,
  consentContact: false,
  hp: '',
  idempotencyKey: '',
};

const labelCls = 'text-sm font-bold text-navy';
const sectionCls = 'bg-white border border-line rounded-2xl p-6 md:p-8 flex flex-col gap-5';

export default function PartnersPage() {
  const dict = useDict();
  const locale = useLocale();
  const href = useLocaleHref();
  const router = useRouter();
  const t = dict.pages.partners;

  const [state, setState] = useState<PartnerFormState>(() => ({
    ...EMPTY,
    idempotencyKey: makeIdempotencyKey(),
  }));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ previewOnly?: boolean } | null>(null);

  useEffect(() => {
    if (!router.isReady) return;
    const c = router.query.category;
    const cat = Array.isArray(c) ? c[0] : c;
    if (cat === 'major-gift') {
      setState((s) => ({ ...s, category: 'major-gift', sponsorshipInterest: true }));
    }
  }, [router.isReady, router.query.category]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || done) return;
    setError(null);
    if (state.hp) {
      setDone({});
      return;
    }
    if (!state.contactName || !state.email) {
      setError(t.errorNameEmail);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.email)) {
      setError(t.errorEmailInvalid);
      return;
    }
    if (!state.organization) {
      setError(t.errorOrg);
      return;
    }
    if (!state.category) {
      setError(t.errorCategory);
      return;
    }
    if (!state.consentPrivacy || !state.consentContact) {
      setError(t.errorConsent);
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitForm('partner', { ...state, locale });
      if (res.preview) {
        setDone({ previewOnly: true });
        return;
      }
      if (!res.ok) {
        setError(
          res.error === 'network_error'
            ? t.errorNetwork
            : res.error === 'service_unavailable'
              ? t.errorService
              : t.errorGeneric,
        );
        return;
      }
      trackPartnerInquiry();
      if (state.sponsorshipInterest) trackMajorGiftInquirySubmitted();
      setDone({});
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <>
        <SeoHead pagePath="/partners" title={t.successTitle} description={t.heroIntro} noindex />
        <PageHero
          eyebrow={t.successHeroEyebrow}
          title={t.successHeroTitle}
          intro={t.successHeroIntro}
        />
        <section>
          <div className="container-page py-16 max-w-[720px] flex flex-col gap-6">
            <div className="bg-mist border border-line rounded-2xl p-7 flex gap-4 items-start">
              <CheckCircle2 className="w-8 h-8 text-red shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-2">
                <h2 className="text-xl font-extrabold text-navy">{t.successNextStepsHeading}</h2>
                <p className="text-base leading-relaxed text-slate">
                  {t.successNextStepsBodyPrefix}
                  <a href="mailto:info@betterstartusa.org" className="font-bold text-navy underline decoration-red underline-offset-4">
                    info@betterstartusa.org
                  </a>
                  {t.successNextStepsBodySuffix}
                </p>
                {done.previewOnly && (
                  <p className="mt-2 text-sm text-slate bg-accent-tint/60 border border-accent/30 rounded-md px-3 py-2">
                    <strong className="text-navy">{t.successPreviewNote}</strong>
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href={href('/')} className="btn-outline">{t.successBackHome}</Link>
              <Link href={href('/programs')} className="btn-navy">{t.successExplorePrograms}</Link>
            </div>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <SeoHead pagePath="/partners" title={t.title} description={t.description} />

      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro} />

      <section>
        <div className="container-page py-12 md:py-16 max-w-[880px] flex flex-col gap-8">
          <PartnersDirectory
            labels={{
              directoryHeading: t.directoryHeading,
              partnersSectionLabel: t.partnersSectionLabel,
              resourcesSectionLabel: t.resourcesSectionLabel,
              emptyStateBody: t.directoryEmptyBody,
              visitWebsiteLabel: t.visitWebsiteLabel,
              categoriesLabel: t.categoriesLabel,
              countiesLabel: t.countiesLabel,
              languagesLabel: t.languagesLabel,
            }}
            locale={locale as 'en' | 'ru' | 'es'}
          />

          <div className={sectionCls}>
            <div className="eyebrow text-red">{t.introHeading}</div>
            <p className="text-[17px] leading-[1.7]">{t.intro}</p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
              {t.partnerTypes.map((p) => (
                <li key={p.title} className="bg-mist rounded-xl p-5 flex flex-col gap-1.5">
                  <h3 className="text-base font-extrabold text-navy">{p.title}</h3>
                  <p className="text-[14px] leading-relaxed text-slate">{p.text}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className={sectionCls}>
            <div className="eyebrow text-red">{t.principlesHeading}</div>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {t.principles.map((p) => (
                <li key={p.title} className="bg-mist rounded-xl p-5 flex flex-col gap-1.5">
                  <h3 className="text-base font-extrabold text-navy">{p.title}</h3>
                  <p className="text-[14px] leading-relaxed text-slate">{p.text}</p>
                </li>
              ))}
            </ul>
          </div>

          <form onSubmit={onSubmit} className="flex flex-col gap-8">
            <input
              type="text"
              name="honeypot"
              tabIndex={-1}
              autoComplete="off"
              value={state.hp}
              onChange={(e) => setState({ ...state, hp: e.target.value })}
              aria-hidden="true"
              className="hidden"
            />

            <div className={sectionCls}>
              <div className="eyebrow text-red">{t.formHeading}</div>
              <p className="text-[15px] leading-relaxed text-slate">{t.formIntro}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="flex flex-col gap-2 md:col-span-2">
                  <label htmlFor="organization" className={labelCls}>{t.orgNameLabel}</label>
                  <input id="organization" required maxLength={200} className="input-field" value={state.organization}
                    onChange={(e) => setState({ ...state, organization: e.target.value })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="website" className={labelCls}>{t.websiteLabel}</label>
                  <input id="website" maxLength={200} className="input-field" value={state.website}
                    onChange={(e) => setState({ ...state, website: e.target.value })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="contactName" className={labelCls}>{t.nameLabel}</label>
                  <input id="contactName" required maxLength={120} className="input-field" value={state.contactName}
                    onChange={(e) => setState({ ...state, contactName: e.target.value })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="roleTitle" className={labelCls}>{t.roleLabel}</label>
                  <input id="roleTitle" maxLength={120} className="input-field" value={state.roleTitle}
                    onChange={(e) => setState({ ...state, roleTitle: e.target.value })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="email" className={labelCls}>{t.emailLabel}</label>
                  <input id="email" type="email" required maxLength={254} className="input-field" value={state.email}
                    onChange={(e) => setState({ ...state, email: e.target.value })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="phone" className={labelCls}>{t.phoneLabel}</label>
                  <input id="phone" type="tel" maxLength={40} className="input-field" value={state.phone}
                    onChange={(e) => setState({ ...state, phone: e.target.value })} />
                </div>
                <div className="flex flex-col gap-2 md:col-span-2">
                  <label htmlFor="category" className={labelCls}>{t.categoryLabel}</label>
                  <select id="category" required className="input-field" value={state.category}
                    onChange={(e) => setState({ ...state, category: e.target.value })}>
                    {Object.entries(t.categoryOptions).map(([key, label]) => (
                      <option key={key} value={key}>{label as string}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label htmlFor="interest" className={labelCls}>{t.interestLabel}</label>
                <textarea id="interest" rows={3} maxLength={700} className="input-field"
                  placeholder={t.interestPlaceholder}
                  value={state.interest}
                  onChange={(e) => setState({ ...state, interest: e.target.value })} />
              </div>

              <div className="flex flex-col gap-2">
                <label htmlFor="relationship" className={labelCls}>{t.relationshipLabel}</label>
                <input id="relationship" maxLength={300} className="input-field"
                  placeholder={t.relationshipPlaceholder}
                  value={state.relationship}
                  onChange={(e) => setState({ ...state, relationship: e.target.value })} />
              </div>
            </div>

            <div className={sectionCls}>
              <div className="eyebrow text-red">{t.jointHeading}</div>
              <label className="inline-flex items-start gap-3 text-ink">
                <input type="checkbox" className="mt-1" checked={state.sponsorshipInterest}
                  onChange={(e) => setState({ ...state, sponsorshipInterest: e.target.checked })} />
                <span className="text-sm leading-[1.6]">
                  <strong className="text-navy">{t.sponsorshipInterestLabel}</strong>
                  <br />
                  <span className="text-[13px] text-slate">{t.sponsorshipInterestHelp}</span>
                  <br />
                  <span>{t.sponsorshipInterestText}</span>
                </span>
              </label>
              {state.sponsorshipInterest && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 bg-mist rounded-xl p-5 border border-line">
                  <div className="flex flex-col gap-2">
                    <label htmlFor="sponsorshipRange" className={labelCls}>{t.sponsorshipRangeLabel}</label>
                    <select id="sponsorshipRange" className="input-field" value={state.sponsorshipRange}
                      onChange={(e) => setState({ ...state, sponsorshipRange: e.target.value })}>
                      {Object.entries(t.sponsorshipRangeOptions).map(([key, label]) => (
                        <option key={key} value={key}>{label as string}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-2">
                    <label htmlFor="sponsorshipTiming" className={labelCls}>{t.sponsorshipTimingLabel}</label>
                    <input id="sponsorshipTiming" maxLength={200} className="input-field"
                      placeholder={t.sponsorshipTimingPlaceholder}
                      value={state.sponsorshipTiming}
                      onChange={(e) => setState({ ...state, sponsorshipTiming: e.target.value })} />
                  </div>
                  <div className="flex flex-col gap-2 md:col-span-2">
                    <label htmlFor="sponsorshipRestricted" className={labelCls}>{t.sponsorshipRestrictedLabel}</label>
                    <input id="sponsorshipRestricted" maxLength={300} className="input-field"
                      placeholder={t.sponsorshipRestrictedPlaceholder}
                      value={state.sponsorshipRestricted}
                      onChange={(e) => setState({ ...state, sponsorshipRestricted: e.target.value })} />
                  </div>
                </div>
              )}
              <div className="flex flex-col gap-2">
                <label htmlFor="about" className={labelCls}>{t.aboutLabel}</label>
                <textarea id="about" rows={3} maxLength={700} className="input-field"
                  placeholder={t.aboutPlaceholder}
                  value={state.about}
                  onChange={(e) => setState({ ...state, about: e.target.value })} />
              </div>
            </div>

            <div className={sectionCls}>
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

              {error && (
                <div className="rounded-lg bg-[#fdecec] border border-red/30 px-3 py-2 text-[13px] text-red flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <button type="submit" disabled={submitting} className="btn-primary text-base py-3.5 self-start disabled:opacity-60">
                {submitting ? (
                  <>
                    <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
                    {t.submitting}
                  </>
                ) : (
                  t.submitButton
                )}
              </button>

              <p className="text-[11px] text-slate/80 leading-snug">{t.privacyNote}</p>
            </div>
          </form>
        </div>
      </section>
    </>
  );
}
