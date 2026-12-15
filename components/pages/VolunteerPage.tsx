import React, { useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import { programs } from '../../lib/programs';
import { submitForm } from '../../lib/submissions';
import { trackVolunteerApplication } from '../../lib/analytics';
import { useDict, useLocale, useLocaleHref } from '../../lib/i18n';

interface VolunteerFormState {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  city: string;
  background: string;
  languages: string;
  interests: string[];
  availability: string;
  start: string;
  notes: string;
  consentPrivacy: boolean;
  consentContact: boolean;
  website: string;
  idempotencyKey: string;
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const EMPTY: VolunteerFormState = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  city: '',
  background: '',
  languages: '',
  interests: [],
  availability: '',
  start: '',
  notes: '',
  consentPrivacy: false,
  consentContact: false,
  website: '',
  idempotencyKey: '',
};

const labelCls = 'text-sm font-bold text-navy';
const sectionCls = 'bg-white border border-line rounded-2xl p-6 md:p-8 flex flex-col gap-5';

export default function VolunteerPage() {
  const dict = useDict();
  const locale = useLocale();
  const href = useLocaleHref();
  const t = dict.pages.volunteer;
  const programLabels = dict.common.programLabels;

  const [state, setState] = useState<VolunteerFormState>(() => ({
    ...EMPTY,
    idempotencyKey: makeIdempotencyKey(),
  }));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ previewOnly?: boolean } | null>(null);

  function toggleInterest(slug: string) {
    setState((s) => ({
      ...s,
      interests: s.interests.includes(slug)
        ? s.interests.filter((x) => x !== slug)
        : [...s.interests, slug],
    }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || done) return;
    setError(null);
    if (state.website) {
      setDone({});
      return;
    }
    if (!state.firstName || !state.lastName || !state.email) {
      setError(t.errorNameEmail);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.email)) {
      setError(t.errorEmailInvalid);
      return;
    }
    if (!state.consentPrivacy || !state.consentContact) {
      setError(t.errorConsent);
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitForm('volunteer', { ...state, locale });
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
      trackVolunteerApplication();
      setDone({});
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <>
        <SeoHead
          pagePath="/volunteer"
          title={t.successTitle}
          description={t.heroIntro}
          noindex
        />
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
                  <a href="mailto:help@betterstartusa.org" className="font-bold text-navy underline decoration-red underline-offset-4">
                    help@betterstartusa.org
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
              <Link href={href('/programs')} className="btn-navy">{t.successLookPrograms}</Link>
            </div>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <SeoHead pagePath="/volunteer" title={t.title} description={t.description} />

      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro} />

      <section>
        <div className="container-page py-12 md:py-16 max-w-[880px] flex flex-col gap-8">
          <div className={sectionCls}>
            <div className="eyebrow text-red">{t.introHeading}</div>
            <p className="text-[17px] leading-[1.7]">{t.introBody}</p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
              {t.roles.map((r) => (
                <li key={r.title} className="bg-mist rounded-xl p-5 flex flex-col gap-1.5">
                  <h3 className="text-base font-extrabold text-navy">{r.title}</h3>
                  <p className="text-[14px] leading-relaxed text-slate">{r.text}</p>
                </li>
              ))}
            </ul>
          </div>

          <form onSubmit={onSubmit} className="flex flex-col gap-8">
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={state.website}
              onChange={(e) => setState({ ...state, website: e.target.value })}
              aria-hidden="true"
              className="hidden"
            />

            <div className={sectionCls}>
              <div className="eyebrow text-red">{t.formHeading}</div>
              <p className="text-[15px] leading-relaxed text-slate">{t.formIntro}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="firstName" className={labelCls}>{t.nameLabel}</label>
                  <input id="firstName" required maxLength={80} className="input-field" value={state.firstName}
                    onChange={(e) => setState({ ...state, firstName: e.target.value })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="email" className={labelCls}>{t.emailLabel}</label>
                  <input id="email" type="email" required maxLength={254} className="input-field"
                    value={state.email} onChange={(e) => setState({ ...state, email: e.target.value })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="phone" className={labelCls}>{t.phoneLabel}</label>
                  <input id="phone" type="tel" maxLength={40} className="input-field" value={state.phone}
                    onChange={(e) => setState({ ...state, phone: e.target.value })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="city" className={labelCls}>{t.cityLabel}</label>
                  <input id="city" maxLength={160} className="input-field" value={state.city}
                    onChange={(e) => setState({ ...state, city: e.target.value })} />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className={labelCls}>{t.interestsLabel}</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {programs.map((p) => (
                    <label key={p.slug} className="inline-flex items-center gap-2 text-ink">
                      <input type="checkbox" checked={state.interests.includes(p.slug)}
                        onChange={() => toggleInterest(p.slug)} />
                      <span>{programLabels[p.slug as keyof typeof programLabels] || p.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label htmlFor="skills" className={labelCls}>{t.skillsLabel}</label>
                <textarea id="skills" rows={3} maxLength={700} className="input-field"
                  placeholder={t.skillsPlaceholder}
                  value={state.background}
                  onChange={(e) => setState({ ...state, background: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="languages" className={labelCls}>{t.languagesLabel}</label>
                <input id="languages" maxLength={200} className="input-field" value={state.languages}
                  onChange={(e) => setState({ ...state, languages: e.target.value })} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="availability" className={labelCls}>{t.availabilityLabel}</label>
                  <select id="availability" className="input-field" value={state.availability}
                    onChange={(e) => setState({ ...state, availability: e.target.value })}>
                    <option value="">{t.availabilityOptions['']}</option>
                    <option value="monthly-few">{t.availabilityOptions['monthly-few']}</option>
                    <option value="weekly-few">{t.availabilityOptions['weekly-few']}</option>
                    <option value="event">{t.availabilityOptions.event}</option>
                    <option value="other">{t.availabilityOptions.other}</option>
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="start" className={labelCls}>{t.startLabel}</label>
                  <input id="start" maxLength={200} className="input-field" placeholder={t.startPlaceholder}
                    value={state.start}
                    onChange={(e) => setState({ ...state, start: e.target.value })} />
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="notes" className={labelCls}>{t.aboutLabel}</label>
                <textarea id="notes" rows={3} maxLength={700} className="input-field"
                  placeholder={t.aboutPlaceholder}
                  value={state.notes}
                  onChange={(e) => setState({ ...state, notes: e.target.value })} />
              </div>
            </div>

            <div className={sectionCls}>
              <div className="eyebrow text-red">{t.consentHeading}</div>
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
