import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import { programs, getProgramBySlug } from '../../lib/programs';
import { submitForm } from '../../lib/submissions';
import { trackApplyStarted, trackApplySubmitted } from '../../lib/analytics';
import { consumeApplyPreselect } from '../../lib/applyPreselect';
import { useDict, useLocale, useLocaleHref } from '../../lib/i18n';

type ProgramSlug = (typeof programs)[number]['slug'];

interface EnglishAnswers { level: string; goals: string; availability: string; }
interface EmotionalAnswers { supportType: string; preferredLanguage: string; format: string; }
interface LifeAnswers { interests: string[]; otherNeeds: string; }
interface CareerAnswers { experience: string; desiredProfession: string; trainingNeeds: string; employmentSituation: string; }
interface StartBizAnswers { capital: string; experience: string; industry: string; idea: string; timeline: string; }
interface BuyBizAnswers {
  liquidCapital: string; acquisitionBudget: string; industry: string;
  ownershipExperience: string; ownershipModel: string; desiredIncome: string;
  acquisitionTimeline: string; e2Interest: boolean; e2Citizenship: string;
  e2Residence: string; e2AttorneyConsulted: string;
}

interface FormState {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  country: string;
  state: string;
  city: string;
  preferredLanguage: string;
  englishProficiency: string;
  preferredContact: string;
  selectedPrograms: ProgramSlug[];
  english: EnglishAnswers;
  emotional: EmotionalAnswers;
  life: LifeAnswers;
  career: CareerAnswers;
  startBiz: StartBizAnswers;
  buyBiz: BuyBizAnswers;
  consentPrivacy: boolean;
  consentContact: boolean;
  website: string;
}

const EMPTY: FormState = {
  firstName: '', lastName: '', email: '', phone: '', country: '', state: '', city: '',
  preferredLanguage: 'English', englishProficiency: '', preferredContact: 'email',
  selectedPrograms: [],
  english: { level: '', goals: '', availability: '' },
  emotional: { supportType: '', preferredLanguage: '', format: '' },
  life: { interests: [], otherNeeds: '' },
  career: { experience: '', desiredProfession: '', trainingNeeds: '', employmentSituation: '' },
  startBiz: { capital: '', experience: '', industry: '', idea: '', timeline: '' },
  buyBiz: {
    liquidCapital: '', acquisitionBudget: '', industry: '',
    ownershipExperience: '', ownershipModel: '', desiredIncome: '',
    acquisitionTimeline: '', e2Interest: false, e2Citizenship: '',
    e2Residence: '', e2AttorneyConsulted: '',
  },
  consentPrivacy: false, consentContact: false, website: '',
};

const labelCls = 'text-sm font-bold text-navy';
const sectionCls = 'bg-white border border-line rounded-2xl p-6 md:p-8 flex flex-col gap-5';
const h2Cls = 'text-[26px] font-extrabold tracking-tight text-navy';

function SectionHeading({ eyebrow, children }: { eyebrow?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      {eyebrow && <div className="eyebrow text-red">{eyebrow}</div>}
      <h2 className={h2Cls}>{children}</h2>
    </div>
  );
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function ApplyPage() {
  const router = useRouter();
  const dict = useDict();
  const locale = useLocale();
  const href = useLocaleHref();
  const pt = dict.pages.apply;
  const f = dict.forms.apply;
  const programLabels = dict.common.programLabels;
  const categoryLabels = dict.common.categories;

  const [state, setState] = useState<FormState>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; previewOnly?: boolean } | null>(null);
  const idempotencyKeyRef = useRef<string>('');
  if (!idempotencyKeyRef.current) idempotencyKeyRef.current = makeIdempotencyKey();

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query.program;
    const qSlug = Array.isArray(q) ? q[0] : q;
    const storedSlug = consumeApplyPreselect();
    const slug =
      (qSlug && getProgramBySlug(qSlug) ? qSlug : undefined) ||
      (storedSlug && getProgramBySlug(storedSlug) ? storedSlug : undefined);
    if (qSlug) {
      router.replace(href('/apply/'), undefined, { shallow: true });
    }
    if (slug) {
      setState((s) =>
        s.selectedPrograms.includes(slug)
          ? s
          : { ...s, selectedPrograms: [...s.selectedPrograms, slug] },
      );
      setTimeout(() => {
        document.getElementById('needs-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    }
    trackApplyStarted();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady]);

  const isSelected = (slug: ProgramSlug) => state.selectedPrograms.includes(slug);

  function toggleProgram(slug: ProgramSlug) {
    setState((s) => ({
      ...s,
      selectedPrograms: s.selectedPrograms.includes(slug)
        ? s.selectedPrograms.filter((x) => x !== slug)
        : [...s.selectedPrograms, slug],
    }));
  }

  function toggleLifeInterest(interest: string) {
    setState((s) => ({
      ...s,
      life: {
        ...s.life,
        interests: s.life.interests.includes(interest)
          ? s.life.interests.filter((i) => i !== interest)
          : [...s.life.interests, interest],
      },
    }));
  }

  function buildPayload(): Record<string, unknown> {
    const selected = state.selectedPrograms;
    const pick: Record<string, unknown> = {
      idempotencyKey: idempotencyKeyRef.current,
      locale,
      firstName: state.firstName.trim(),
      lastName: state.lastName.trim(),
      email: state.email.trim(),
      phone: state.phone.trim(),
      country: state.country.trim(),
      state: state.state.trim(),
      city: state.city.trim(),
      preferredLanguage: state.preferredLanguage,
      englishProficiency: state.englishProficiency,
      preferredContact: state.preferredContact,
      programs: selected,
      consentPrivacy: state.consentPrivacy,
      consentContact: state.consentContact,
      website: state.website,
      programAnswers: {} as Record<string, unknown>,
    };
    const answers = pick.programAnswers as Record<string, unknown>;
    if (selected.includes('english')) answers.english = state.english;
    if (selected.includes('emotional-support')) answers.emotional = state.emotional;
    if (selected.includes('life-in-america')) answers.life = state.life;
    if (selected.includes('career')) answers.career = state.career;
    if (selected.includes('start-business')) answers.startBiz = state.startBiz;
    if (selected.includes('buy-business')) answers.buyBiz = state.buyBiz;
    return pick;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || result?.ok) return;
    setError(null);
    if (state.website) {
      setResult({ ok: true });
      return;
    }
    if (!state.firstName || !state.lastName || !state.email) {
      setError(f.errorNameEmail);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.email)) {
      setError(f.errorEmailInvalid);
      return;
    }
    if (state.selectedPrograms.length === 0) {
      setError(f.errorProgramRequired);
      return;
    }
    if (!state.consentPrivacy || !state.consentContact) {
      setError(f.errorConsent);
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitForm('apply', buildPayload());
      if (res.preview) {
        setResult({ ok: true, previewOnly: true });
        return;
      }
      if (!res.ok) {
        setError(
          res.error === 'network_error'
            ? f.errorNetwork
            : res.error === 'service_unavailable'
              ? f.errorService
              : f.errorGeneric,
        );
        return;
      }
      trackApplySubmitted();
      setResult({ ok: true });
    } finally {
      setSubmitting(false);
    }
  }

  if (result?.ok) {
    return (
      <>
        <SeoHead pagePath="/apply" title={pt.successTitle} description={pt.heroIntro} noindex />
        <PageHero
          eyebrow={pt.successHeroEyebrow}
          title={pt.successHeroTitle}
          intro={pt.successHeroIntro}
        />
        <section>
          <div className="container-page py-16 max-w-[720px] flex flex-col gap-6">
            <div className="bg-mist border border-line rounded-2xl p-7 flex gap-4 items-start">
              <CheckCircle2 className="w-8 h-8 text-red shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-2">
                <h2 className="text-xl font-extrabold text-navy">{pt.successNextStepsHeading}</h2>
                <p className="text-base leading-relaxed text-slate">
                  {pt.successNextStepsBodyPrefix}
                  <a href="mailto:help@betterstartusa.org" className="font-bold text-navy underline decoration-red underline-offset-4">
                    help@betterstartusa.org
                  </a>
                  {pt.successNextStepsBodySuffix}
                </p>
                {result.previewOnly && (
                  <p className="mt-2 text-sm text-slate bg-accent-tint/60 border border-accent/30 rounded-md px-3 py-2">
                    <strong className="text-navy">{pt.successPreviewNote}</strong>
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href={href('/')} className="btn-outline">{pt.successBackHome}</Link>
              <Link href={href('/programs')} className="btn-navy">{pt.successExplorePrograms}</Link>
            </div>
          </div>
        </section>
      </>
    );
  }

  const LIFE_INTEREST_KEYS = ['legal', 'financial', 'community', 'housing', 'banking', 'transport'] as const;

  return (
    <>
      <SeoHead pagePath="/apply" title={pt.title} description={pt.description} />

      <PageHero eyebrow={pt.heroEyebrow} title={pt.heroTitle} intro={pt.heroIntro} />

      <section>
        <form onSubmit={onSubmit} className="container-page py-12 md:py-16 flex flex-col gap-8 max-w-[880px]">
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
            <SectionHeading eyebrow={f.generalEyebrow}>{f.generalHeading}</SectionHeading>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="flex flex-col gap-2">
                <label htmlFor="firstName" className={labelCls}>{f.firstNameLabel}</label>
                <input id="firstName" required maxLength={80} className="input-field" value={state.firstName}
                  onChange={(e) => setState({ ...state, firstName: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="lastName" className={labelCls}>{f.lastNameLabel}</label>
                <input id="lastName" required maxLength={80} className="input-field" value={state.lastName}
                  onChange={(e) => setState({ ...state, lastName: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="email" className={labelCls}>{f.emailLabel}</label>
                <input id="email" type="email" required maxLength={254} autoComplete="email" className="input-field"
                  value={state.email} onChange={(e) => setState({ ...state, email: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="phone" className={labelCls}>
                  {f.phoneLabel} <span className="text-slate font-normal">{f.phoneOptional}</span>
                </label>
                <input id="phone" type="tel" maxLength={40} autoComplete="tel" className="input-field"
                  value={state.phone} onChange={(e) => setState({ ...state, phone: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="country" className={labelCls}>{f.countryLabel}</label>
                <input id="country" required maxLength={80} className="input-field" value={state.country}
                  onChange={(e) => setState({ ...state, country: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="state" className={labelCls}>{f.stateLabel}</label>
                <input id="state" maxLength={80} className="input-field" value={state.state}
                  onChange={(e) => setState({ ...state, state: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2 md:col-span-2">
                <label htmlFor="city" className={labelCls}>{f.cityLabel}</label>
                <input id="city" maxLength={80} className="input-field" value={state.city}
                  onChange={(e) => setState({ ...state, city: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="preferredLanguage" className={labelCls}>{f.preferredLanguageLabel}</label>
                <select id="preferredLanguage" className="input-field" value={state.preferredLanguage}
                  onChange={(e) => setState({ ...state, preferredLanguage: e.target.value })}>
                  <option value="English">{f.languages.english}</option>
                  <option value="Russian">{f.languages.russian}</option>
                  <option value="Spanish">{f.languages.spanish}</option>
                  <option value="Ukrainian">{f.languages.ukrainian}</option>
                  <option value="Belarusian">{f.languages.belarusian}</option>
                  <option value="Other">{f.languages.other}</option>
                </select>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="englishProficiency" className={labelCls}>{f.englishProficiencyLabel}</label>
                <select id="englishProficiency" className="input-field" value={state.englishProficiency}
                  onChange={(e) => setState({ ...state, englishProficiency: e.target.value })}>
                  <option value="">{f.englishProficiency.none}</option>
                  <option value="none">{f.englishProficiency.noneYet}</option>
                  <option value="basic">{f.englishProficiency.basic}</option>
                  <option value="intermediate">{f.englishProficiency.intermediate}</option>
                  <option value="advanced">{f.englishProficiency.advanced}</option>
                  <option value="native">{f.englishProficiency.native}</option>
                </select>
              </div>
              <div className="flex flex-col gap-2 md:col-span-2">
                <span className={labelCls}>{f.preferredContactLabel}</span>
                <div className="flex flex-wrap gap-4">
                  {(['email', 'phone', 'text'] as const).map((m) => (
                    <label key={m} className="inline-flex items-center gap-2 text-ink">
                      <input type="radio" name="preferredContact" value={m}
                        checked={state.preferredContact === m}
                        onChange={() => setState({ ...state, preferredContact: m })} />
                      <span>{f.contactMethods[m]}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div id="needs-section" className={sectionCls}>
            <SectionHeading eyebrow={f.programsEyebrow}>{f.programsHeading}</SectionHeading>
            <p className="text-base leading-relaxed text-slate">{f.programsIntro}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {programs.map((p) => {
                const checked = isSelected(p.slug);
                const waitlist = p.availability === 'waitlist';
                const label = programLabels[p.slug as keyof typeof programLabels] || p.label;
                const catLabel = categoryLabels[p.category];
                return (
                  <label key={p.slug}
                    className={`flex gap-3 items-start border rounded-xl p-4 cursor-pointer transition ${
                      checked ? 'border-red bg-mist' : 'border-line hover:border-navy'
                    }`}>
                    <input type="checkbox" checked={checked} onChange={() => toggleProgram(p.slug)} className="mt-1" />
                    <span className="flex flex-col gap-1">
                      <span className="text-[15px] font-extrabold text-navy">{label}</span>
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-[12px] font-bold uppercase tracking-wider text-red">{catLabel}</span>
                        {waitlist && (
                          <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-accent-tint text-navy border border-accent/40">
                            {f.waitlistLabel}
                          </span>
                        )}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            {state.selectedPrograms.some((s) => {
              const p = programs.find((x) => x.slug === s);
              return p?.availability === 'waitlist';
            }) && (
              <p className="rounded-xl bg-accent-tint/70 border border-accent/30 p-4 text-sm leading-[1.6] text-navy">
                {f.waitlistWarning}
              </p>
            )}
          </div>

          {isSelected('english') && (
            <div className={sectionCls}>
              <SectionHeading eyebrow={f.englishEyebrow}>{f.englishHeading}</SectionHeading>
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="englishLevel" className={labelCls}>{f.englishLevelLabel}</label>
                  <select id="englishLevel" className="input-field"
                    value={state.english.level}
                    onChange={(e) => setState({ ...state, english: { ...state.english, level: e.target.value } })}>
                    <option value="">{f.chooseOne}</option>
                    <option value="none">{f.englishLevelOptions.none}</option>
                    <option value="basic">{f.englishLevelOptions.basic}</option>
                    <option value="intermediate">{f.englishLevelOptions.intermediate}</option>
                    <option value="advanced">{f.englishLevelOptions.advanced}</option>
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="englishGoals" className={labelCls}>{f.englishGoalsLabel}</label>
                  <textarea id="englishGoals" rows={3} maxLength={500} className="input-field"
                    placeholder={f.englishGoalsPlaceholder}
                    value={state.english.goals}
                    onChange={(e) => setState({ ...state, english: { ...state.english, goals: e.target.value } })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="englishAvailability" className={labelCls}>{f.englishAvailabilityLabel}</label>
                  <input id="englishAvailability" maxLength={200} className="input-field"
                    placeholder={f.englishAvailabilityPlaceholder}
                    value={state.english.availability}
                    onChange={(e) => setState({ ...state, english: { ...state.english, availability: e.target.value } })} />
                </div>
              </div>
            </div>
          )}

          {isSelected('emotional-support') && (
            <div className={sectionCls}>
              <SectionHeading eyebrow={f.emotionalEyebrow}>{f.emotionalHeading}</SectionHeading>
              <p className="rounded-xl bg-accent-tint/70 border border-accent/30 p-4 text-sm leading-[1.6] flex gap-3 items-start">
                <AlertCircle className="w-5 h-5 mt-0.5 text-red shrink-0" aria-hidden="true" />
                <span>{f.emotionalCrisis}</span>
              </p>
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="emoType" className={labelCls}>{f.emotionalTypeLabel}</label>
                  <select id="emoType" className="input-field"
                    value={state.emotional.supportType}
                    onChange={(e) => setState({ ...state, emotional: { ...state.emotional, supportType: e.target.value } })}>
                    <option value="">{f.chooseOne}</option>
                    <option value="peer">{f.emotionalTypeOptions.peer}</option>
                    <option value="resources">{f.emotionalTypeOptions.resources}</option>
                    <option value="professional">{f.emotionalTypeOptions.professional}</option>
                    <option value="notSure">{f.emotionalTypeOptions.notSure}</option>
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="emoLang" className={labelCls}>{f.emotionalLangLabel}</label>
                  <input id="emoLang" maxLength={80} className="input-field"
                    value={state.emotional.preferredLanguage}
                    onChange={(e) => setState({ ...state, emotional: { ...state.emotional, preferredLanguage: e.target.value } })} />
                </div>
                <div className="flex flex-col gap-2">
                  <span className={labelCls}>{f.emotionalFormatLabel}</span>
                  <div className="flex flex-wrap gap-4">
                    {(['individual', 'group', 'either'] as const).map((v) => (
                      <label key={v} className="inline-flex items-center gap-2 text-ink">
                        <input type="radio" name="emoFormat" value={v}
                          checked={state.emotional.format === v}
                          onChange={() => setState({ ...state, emotional: { ...state.emotional, format: v } })} />
                        <span>{f.emotionalFormatOptions[v]}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {isSelected('life-in-america') && (
            <div className={sectionCls}>
              <SectionHeading eyebrow={f.lifeEyebrow}>{f.lifeHeading}</SectionHeading>
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <span className={labelCls}>{f.lifeInterestsLabel}</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {LIFE_INTEREST_KEYS.map((it) => (
                      <label key={it} className="inline-flex items-center gap-2 text-ink">
                        <input type="checkbox" checked={state.life.interests.includes(it)}
                          onChange={() => toggleLifeInterest(it)} />
                        <span>{f.lifeInterests[it]}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="otherNeeds" className={labelCls}>{f.lifeOtherLabel}</label>
                  <textarea id="otherNeeds" rows={3} maxLength={500} className="input-field"
                    value={state.life.otherNeeds}
                    onChange={(e) => setState({ ...state, life: { ...state.life, otherNeeds: e.target.value } })} />
                </div>
              </div>
            </div>
          )}

          {isSelected('career') && (
            <div className={sectionCls}>
              <SectionHeading eyebrow={f.careerEyebrow}>{f.careerHeading}</SectionHeading>
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="careerExp" className={labelCls}>{f.careerExperienceLabel}</label>
                  <textarea id="careerExp" rows={3} maxLength={500} className="input-field"
                    placeholder={f.careerExperiencePlaceholder}
                    value={state.career.experience}
                    onChange={(e) => setState({ ...state, career: { ...state.career, experience: e.target.value } })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="desiredProfession" className={labelCls}>{f.careerDesiredLabel}</label>
                  <input id="desiredProfession" maxLength={200} className="input-field"
                    value={state.career.desiredProfession}
                    onChange={(e) => setState({ ...state, career: { ...state.career, desiredProfession: e.target.value } })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="trainingNeeds" className={labelCls}>{f.careerTrainingLabel}</label>
                  <input id="trainingNeeds" maxLength={200} className="input-field"
                    placeholder={f.careerTrainingPlaceholder}
                    value={state.career.trainingNeeds}
                    onChange={(e) => setState({ ...state, career: { ...state.career, trainingNeeds: e.target.value } })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="employmentSituation" className={labelCls}>{f.careerEmploymentLabel}</label>
                  <select id="employmentSituation" className="input-field"
                    value={state.career.employmentSituation}
                    onChange={(e) => setState({ ...state, career: { ...state.career, employmentSituation: e.target.value } })}>
                    <option value="">{f.chooseOne}</option>
                    <option value="notWorking">{f.careerEmploymentOptions.notWorking}</option>
                    <option value="partTime">{f.careerEmploymentOptions.partTime}</option>
                    <option value="fullTimeChange">{f.careerEmploymentOptions.fullTimeChange}</option>
                    <option value="selfEmployed">{f.careerEmploymentOptions.selfEmployed}</option>
                    <option value="other">{f.careerEmploymentOptions.other}</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {isSelected('start-business') && (
            <div className={sectionCls}>
              <SectionHeading eyebrow={f.startBizEyebrow}>{f.startBizHeading}</SectionHeading>
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="sbCapital" className={labelCls}>{f.startBizCapitalLabel}</label>
                  <select id="sbCapital" className="input-field"
                    value={state.startBiz.capital}
                    onChange={(e) => setState({ ...state, startBiz: { ...state.startBiz, capital: e.target.value } })}>
                    <option value="">{f.preferNotToSay}</option>
                    {Object.entries(f.startBizCapital).map(([k, v]) => (
                      <option key={k} value={k}>{v as string}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="sbExperience" className={labelCls}>{f.startBizExperienceLabel}</label>
                  <textarea id="sbExperience" rows={2} maxLength={500} className="input-field"
                    placeholder={f.startBizExperiencePlaceholder}
                    value={state.startBiz.experience}
                    onChange={(e) => setState({ ...state, startBiz: { ...state.startBiz, experience: e.target.value } })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="sbIndustry" className={labelCls}>{f.startBizIndustryLabel}</label>
                  <input id="sbIndustry" maxLength={200} className="input-field"
                    value={state.startBiz.industry}
                    onChange={(e) => setState({ ...state, startBiz: { ...state.startBiz, industry: e.target.value } })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="sbIdea" className={labelCls}>{f.startBizIdeaLabel}</label>
                  <textarea id="sbIdea" rows={3} maxLength={500} className="input-field"
                    value={state.startBiz.idea}
                    onChange={(e) => setState({ ...state, startBiz: { ...state.startBiz, idea: e.target.value } })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="sbTimeline" className={labelCls}>{f.startBizTimelineLabel}</label>
                  <select id="sbTimeline" className="input-field"
                    value={state.startBiz.timeline}
                    onChange={(e) => setState({ ...state, startBiz: { ...state.startBiz, timeline: e.target.value } })}>
                    <option value="">{f.chooseOne}</option>
                    {Object.entries(f.startBizTimeline).map(([k, v]) => (
                      <option key={k} value={k}>{v as string}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {isSelected('buy-business') && (
            <div className={sectionCls}>
              <SectionHeading eyebrow={f.buyBizEyebrow}>{f.buyBizHeading}</SectionHeading>
              <p className="rounded-xl bg-mist border border-line p-4 text-sm leading-[1.6] text-slate">
                {f.buyBizIntro}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="bbLiquid" className={labelCls}>{f.buyBizLiquidLabel}</label>
                  <select id="bbLiquid" className="input-field"
                    value={state.buyBiz.liquidCapital}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, liquidCapital: e.target.value } })}>
                    <option value="">{f.preferNotToSay}</option>
                    {Object.entries(f.buyBizBudgets).map(([k, v]) => (
                      <option key={k} value={k}>{v as string}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="bbBudget" className={labelCls}>{f.buyBizBudgetLabel}</label>
                  <select id="bbBudget" className="input-field"
                    value={state.buyBiz.acquisitionBudget}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, acquisitionBudget: e.target.value } })}>
                    <option value="">{f.preferNotToSay}</option>
                    {Object.entries(f.buyBizBudgets).map(([k, v]) => (
                      <option key={k} value={k}>{v as string}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="bbIndustry" className={labelCls}>{f.buyBizIndustryLabel}</label>
                  <input id="bbIndustry" maxLength={200} className="input-field"
                    value={state.buyBiz.industry}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, industry: e.target.value } })} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="bbOwnership" className={labelCls}>{f.buyBizOwnershipExpLabel}</label>
                  <select id="bbOwnership" className="input-field"
                    value={state.buyBiz.ownershipExperience}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, ownershipExperience: e.target.value } })}>
                    <option value="">{f.chooseOne}</option>
                    {Object.entries(f.buyBizOwnershipExp).map(([k, v]) => (
                      <option key={k} value={k}>{v as string}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="bbOwnershipModel" className={labelCls}>{f.buyBizOwnershipModelLabel}</label>
                  <select id="bbOwnershipModel" className="input-field"
                    value={state.buyBiz.ownershipModel}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, ownershipModel: e.target.value } })}>
                    <option value="">{f.chooseOne}</option>
                    {Object.entries(f.buyBizOwnershipModels).map(([k, v]) => (
                      <option key={k} value={k}>{v as string}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="bbIncome" className={labelCls}>{f.buyBizIncomeLabel}</label>
                  <input id="bbIncome" maxLength={120} className="input-field"
                    placeholder={f.buyBizIncomePlaceholder}
                    value={state.buyBiz.desiredIncome}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, desiredIncome: e.target.value } })} />
                </div>
                <div className="flex flex-col gap-2 md:col-span-2">
                  <label htmlFor="bbTimeline" className={labelCls}>{f.buyBizTimelineLabel}</label>
                  <select id="bbTimeline" className="input-field"
                    value={state.buyBiz.acquisitionTimeline}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, acquisitionTimeline: e.target.value } })}>
                    <option value="">{f.chooseOne}</option>
                    {Object.entries(f.buyBizTimeline).map(([k, v]) => (
                      <option key={k} value={k}>{v as string}</option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="mt-2 inline-flex items-start gap-3 text-ink">
                <input type="checkbox" className="mt-1" checked={state.buyBiz.e2Interest}
                  onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, e2Interest: e.target.checked } })} />
                <span className="text-sm">
                  <strong className="text-navy">{f.buyBizE2Label}</strong> {f.buyBizE2Body}
                </span>
              </label>

              {state.buyBiz.e2Interest && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 bg-mist rounded-xl p-5 border border-line">
                  <div className="flex flex-col gap-2 md:col-span-2">
                    <p className="text-xs leading-[1.6] text-slate">{f.buyBizE2Note}</p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <label htmlFor="e2Citizenship" className={labelCls}>{f.buyBizE2Citizenship}</label>
                    <input id="e2Citizenship" maxLength={120} className="input-field"
                      value={state.buyBiz.e2Citizenship}
                      onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, e2Citizenship: e.target.value } })} />
                  </div>
                  <div className="flex flex-col gap-2">
                    <label htmlFor="e2Residence" className={labelCls}>{f.buyBizE2Residence}</label>
                    <input id="e2Residence" maxLength={120} className="input-field"
                      value={state.buyBiz.e2Residence}
                      onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, e2Residence: e.target.value } })} />
                  </div>
                  <div className="flex flex-col gap-2 md:col-span-2">
                    <label htmlFor="e2Attorney" className={labelCls}>{f.buyBizE2Attorney}</label>
                    <select id="e2Attorney" className="input-field"
                      value={state.buyBiz.e2AttorneyConsulted}
                      onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, e2AttorneyConsulted: e.target.value } })}>
                      <option value="">{f.chooseOne}</option>
                      <option value="yes">{f.buyBizE2AttorneyOptions.yes}</option>
                      <option value="planning">{f.buyBizE2AttorneyOptions.planning}</option>
                      <option value="no">{f.buyBizE2AttorneyOptions.no}</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className={sectionCls}>
            <SectionHeading eyebrow={f.consentEyebrow}>{f.consentHeading}</SectionHeading>
            <label className="inline-flex items-start gap-3 text-ink">
              <input type="checkbox" className="mt-1" checked={state.consentPrivacy}
                onChange={(e) => setState({ ...state, consentPrivacy: e.target.checked })} />
              <span className="text-sm leading-[1.6]">
                {f.consentPrivacyPrefix}
                <Link href={href('/privacy')} className="font-bold text-navy underline decoration-red underline-offset-4">
                  {f.consentPrivacyLink}
                </Link>
                {f.consentPrivacyAnd}
                <Link href={href('/terms')} className="font-bold text-navy underline decoration-red underline-offset-4">
                  {f.consentTermsLink}
                </Link>
                {f.consentPrivacySuffix}
              </span>
            </label>
            <label className="inline-flex items-start gap-3 text-ink">
              <input type="checkbox" className="mt-1" checked={state.consentContact}
                onChange={(e) => setState({ ...state, consentContact: e.target.checked })} />
              <span className="text-sm leading-[1.6]">{f.consentContactBody}</span>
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
                  {f.submitting}
                </>
              ) : (
                f.submitButton
              )}
            </button>

            <p className="flex items-center gap-1.5 text-[11px] text-slate/80 leading-snug">
              <ShieldCheck className="w-[14px] h-[14px] shrink-0" aria-hidden="true" />
              {f.privacyNote}
            </p>
          </div>
        </form>
      </section>
    </>
  );
}
