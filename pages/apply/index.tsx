import React, { useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import PageHero from '../../components/PageHero';
import { programs, getProgramBySlug } from '../../lib/programs';
import { submitForm } from '../../lib/submissions';
import { trackApplyStarted, trackApplySubmitted } from '../../lib/analytics';
import { consumeApplyPreselect } from '../../lib/applyPreselect';

type ProgramSlug = (typeof programs)[number]['slug'];

interface EnglishAnswers {
  level: string;
  goals: string;
  availability: string;
}

interface EmotionalAnswers {
  supportType: string;
  preferredLanguage: string;
  format: string;
}

interface LifeAnswers {
  interests: string[];
  otherNeeds: string;
}

interface CareerAnswers {
  experience: string;
  desiredProfession: string;
  trainingNeeds: string;
  employmentSituation: string;
}

interface StartBizAnswers {
  capital: string;
  experience: string;
  industry: string;
  idea: string;
  timeline: string;
}

interface BuyBizAnswers {
  liquidCapital: string;
  acquisitionBudget: string;
  industry: string;
  ownershipExperience: string;
  ownershipModel: string;
  desiredIncome: string;
  acquisitionTimeline: string;
  e2Interest: boolean;
  e2Citizenship: string;
  e2Residence: string;
  e2AttorneyConsulted: string;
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
  website: string; // honeypot
}

const EMPTY: FormState = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  country: '',
  state: '',
  city: '',
  preferredLanguage: 'English',
  englishProficiency: '',
  preferredContact: 'email',
  selectedPrograms: [],
  english: { level: '', goals: '', availability: '' },
  emotional: { supportType: '', preferredLanguage: '', format: '' },
  life: { interests: [], otherNeeds: '' },
  career: { experience: '', desiredProfession: '', trainingNeeds: '', employmentSituation: '' },
  startBiz: { capital: '', experience: '', industry: '', idea: '', timeline: '' },
  buyBiz: {
    liquidCapital: '',
    acquisitionBudget: '',
    industry: '',
    ownershipExperience: '',
    ownershipModel: '',
    desiredIncome: '',
    acquisitionTimeline: '',
    e2Interest: false,
    e2Citizenship: '',
    e2Residence: '',
    e2AttorneyConsulted: '',
  },
  consentPrivacy: false,
  consentContact: false,
  website: '',
};

const LIFE_INTERESTS = [
  'Legal resources',
  'Financial literacy',
  'Community integration',
  'Housing',
  'Banking and credit',
  'Transportation',
];

const ACQUISITION_BUDGETS = [
  'Under $100,000',
  '$100,000 – $299,999',
  '$300,000 – $499,999',
  '$500,000 – $999,999',
  '$1,000,000 or more',
  'Not sure',
  'Prefer not to say',
];

const OWNERSHIP_MODELS = [
  'Owner-operated',
  'Owner-managed',
  'Management-supported',
  'Strategic ownership',
  'Not sure',
];

const START_BIZ_CAPITAL = [
  'Under $10,000',
  '$10,000 – $50,000',
  '$50,000 – $100,000',
  '$100,000 or more',
  'Not sure',
];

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

// Random enough to be collision-free across concurrent users; not security-critical.
function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function Apply() {
  const router = useRouter();
  const [state, setState] = useState<FormState>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SubmitResultView | null>(null);
  // Stable per-mount idempotency key; backend writes with ConditionExpression,
  // so a double-submit (double-click, network retry) returns the same record.
  const idempotencyKeyRef = useRef<string>('');
  if (!idempotencyKeyRef.current) idempotencyKeyRef.current = makeIdempotencyKey();

  // Preselect from sessionStorage (set by program-page CTA). Never from the
  // URL query — see lib/applyPreselect.ts for the privacy rationale.
  useEffect(() => {
    if (!router.isReady) return;
    // If an old external link arrives with ?program=X, honor the preselect
    // but immediately strip the query so it doesn't linger in copied URLs.
    const q = router.query.program;
    const qSlug = Array.isArray(q) ? q[0] : q;
    const storedSlug = consumeApplyPreselect();
    const slug = (qSlug && getProgramBySlug(qSlug) ? qSlug : undefined) ||
      (storedSlug && getProgramBySlug(storedSlug) ? storedSlug : undefined);
    if (qSlug) {
      router.replace('/apply/', undefined, { shallow: true });
    }
    if (slug) {
      setState((s) =>
        s.selectedPrograms.includes(slug) ? s : { ...s, selectedPrograms: [...s.selectedPrograms, slug] }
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

  // Build the payload fresh on submit so there is no chance a deselected
  // program's answers slip in between keystrokes and submit.
  function buildPayload(): Record<string, unknown> {
    const selected = state.selectedPrograms;
    const pick: Record<string, unknown> = {
      idempotencyKey: idempotencyKeyRef.current,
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
    // Strict allowlist: only include answers for currently-selected programs.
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

    // Honeypot — silently pretend success so bots don't retry.
    if (state.website) {
      setResult({ ok: true });
      return;
    }

    if (!state.firstName || !state.lastName || !state.email) {
      setError('Please fill in your name and email.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (state.selectedPrograms.length === 0) {
      setError('Please choose at least one program you are interested in.');
      return;
    }
    if (!state.consentPrivacy || !state.consentContact) {
      setError('Please acknowledge the two required consent items.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitForm('apply', buildPayload());
      if (res.preview) {
        // Dev/staging only — never reached in production because preview is
        // gated to NODE_ENV !== 'production' in lib/submissions.ts.
        setResult({ ok: true, previewOnly: true });
        return;
      }
      if (!res.ok) {
        setError(
          res.error === 'network_error'
            ? "We couldn't reach our server. Please try again in a moment, or email info@betterstartusa.org."
            : res.error === 'service_unavailable'
              ? 'Our submissions service is temporarily unavailable. Please email info@betterstartusa.org and we will follow up.'
              : "Something went wrong on our side. Please try again, or email info@betterstartusa.org."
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
    return <SuccessPanel previewOnly={result.previewOnly} />;
  }

  return (
    <>
      <Head>
        <title>Apply — Better Start USA Foundation, Inc.</title>
        <meta
          name="description"
          content="One short form to tell us which BSUSA programs can help you. You can select more than one."
        />
      </Head>

      <PageHero
        eyebrow="Apply"
        title="Tell us what you need"
        intro="One short form covers every program. You can select more than one. We follow up by email or phone within a few business days."
      />

      <section>
        <form onSubmit={onSubmit} className="container-page py-12 md:py-16 flex flex-col gap-8 max-w-[880px]">
          {/* Honeypot (invisible to humans) */}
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

          {/* General */}
          <div className={sectionCls}>
            <SectionHeading eyebrow="About you">Your contact information</SectionHeading>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="flex flex-col gap-2">
                <label htmlFor="firstName" className={labelCls}>First name *</label>
                <input id="firstName" required maxLength={80} className="input-field" value={state.firstName}
                  onChange={(e) => setState({ ...state, firstName: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="lastName" className={labelCls}>Last name *</label>
                <input id="lastName" required maxLength={80} className="input-field" value={state.lastName}
                  onChange={(e) => setState({ ...state, lastName: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="email" className={labelCls}>Email *</label>
                <input id="email" type="email" required maxLength={254} autoComplete="email" className="input-field"
                  value={state.email} onChange={(e) => setState({ ...state, email: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="phone" className={labelCls}>Phone <span className="text-slate font-normal">(optional)</span></label>
                <input id="phone" type="tel" maxLength={40} autoComplete="tel" className="input-field"
                  value={state.phone} onChange={(e) => setState({ ...state, phone: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="country" className={labelCls}>Country of residence *</label>
                <input id="country" required maxLength={80} className="input-field" value={state.country}
                  onChange={(e) => setState({ ...state, country: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="state" className={labelCls}>State / Region</label>
                <input id="state" maxLength={80} className="input-field" value={state.state}
                  onChange={(e) => setState({ ...state, state: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2 md:col-span-2">
                <label htmlFor="city" className={labelCls}>City</label>
                <input id="city" maxLength={80} className="input-field" value={state.city}
                  onChange={(e) => setState({ ...state, city: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="preferredLanguage" className={labelCls}>Preferred language</label>
                <select id="preferredLanguage" className="input-field" value={state.preferredLanguage}
                  onChange={(e) => setState({ ...state, preferredLanguage: e.target.value })}>
                  <option>English</option>
                  <option>Russian</option>
                  <option>Spanish</option>
                  <option>Ukrainian</option>
                  <option>Belarusian</option>
                  <option>Other</option>
                </select>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="englishProficiency" className={labelCls}>English proficiency</label>
                <select id="englishProficiency" className="input-field" value={state.englishProficiency}
                  onChange={(e) => setState({ ...state, englishProficiency: e.target.value })}>
                  <option value="">Prefer not to say</option>
                  <option value="none">No English yet</option>
                  <option value="basic">Basic</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                  <option value="native">Native / near-native</option>
                </select>
              </div>
              <div className="flex flex-col gap-2 md:col-span-2">
                <span className={labelCls}>Preferred contact method</span>
                <div className="flex flex-wrap gap-4">
                  {(['email', 'phone', 'text'] as const).map((m) => (
                    <label key={m} className="inline-flex items-center gap-2 text-ink">
                      <input type="radio" name="preferredContact" value={m}
                        checked={state.preferredContact === m}
                        onChange={() => setState({ ...state, preferredContact: m })} />
                      <span className="capitalize">{m}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Which programs */}
          <div id="needs-section" className={sectionCls}>
            <SectionHeading eyebrow="Your needs">What assistance do you need?</SectionHeading>
            <p className="text-base leading-relaxed text-slate">Select all that apply. You can combine
              Personal Integration and Economic Development programs.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {programs.map((p) => {
                const checked = isSelected(p.slug);
                const waitlist = p.availability === 'waitlist';
                return (
                  <label key={p.slug}
                    className={`flex gap-3 items-start border rounded-xl p-4 cursor-pointer transition ${
                      checked ? 'border-red bg-mist' : 'border-line hover:border-navy'
                    }`}>
                    <input type="checkbox" checked={checked} onChange={() => toggleProgram(p.slug)} className="mt-1" />
                    <span className="flex flex-col gap-1">
                      <span className="text-[15px] font-extrabold text-navy">{p.label}</span>
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-[12px] font-bold uppercase tracking-wider text-red">{p.categoryLabel}</span>
                        {waitlist && (
                          <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-accent-tint text-navy border border-accent/40">
                            Waitlist only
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
                <strong>Heads up:</strong> one or more programs you selected are currently accepting
                waitlist applications only. We&apos;ll follow up as soon as capacity opens.
              </p>
            )}
          </div>

          {/* English */}
          {isSelected('english') && (
            <div className={sectionCls}>
              <SectionHeading eyebrow="English Language Learning">A few details about your English goals</SectionHeading>
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="englishLevel" className={labelCls}>Your current English level</label>
                  <select id="englishLevel" className="input-field"
                    value={state.english.level}
                    onChange={(e) => setState({ ...state, english: { ...state.english, level: e.target.value } })}>
                    <option value="">Choose one</option>
                    <option value="none">None — I am just starting</option>
                    <option value="basic">Basic — simple sentences, everyday words</option>
                    <option value="intermediate">Intermediate — conversations with some difficulty</option>
                    <option value="advanced">Advanced — comfortable in most situations</option>
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="englishGoals" className={labelCls}>What do you want to use English for?</label>
                  <textarea id="englishGoals" rows={3} maxLength={500} className="input-field"
                    placeholder="e.g. everyday life, professional work, a job interview coming up, conversation practice"
                    value={state.english.goals}
                    onChange={(e) => setState({ ...state, english: { ...state.english, goals: e.target.value } })}/>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="englishAvailability" className={labelCls}>When are you usually available?</label>
                  <input id="englishAvailability" maxLength={200} className="input-field"
                    placeholder="e.g. weekday evenings, Saturday mornings"
                    value={state.english.availability}
                    onChange={(e) => setState({ ...state, english: { ...state.english, availability: e.target.value } })}/>
                </div>
              </div>
            </div>
          )}

          {/* Emotional */}
          {isSelected('emotional-support') && (
            <div className={sectionCls}>
              <SectionHeading eyebrow="Emotional Well-being">General support request</SectionHeading>
              <p className="rounded-xl bg-accent-tint/70 border border-accent/30 p-4 text-sm leading-[1.6] flex gap-3 items-start">
                <AlertCircle className="w-5 h-5 mt-0.5 text-red shrink-0" aria-hidden="true" />
                <span>
                  We do not ask about diagnoses, medical history, or clinical details on this form. If you
                  are in crisis, please call or text <strong>988</strong> (Suicide &amp; Crisis Lifeline),
                  text <strong>HOME to 741741</strong> (Crisis Text Line), or call <strong>911</strong>.
                </span>
              </p>
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="emoType" className={labelCls}>General type of support you are looking for</label>
                  <select id="emoType" className="input-field"
                    value={state.emotional.supportType}
                    onChange={(e) => setState({ ...state, emotional: { ...state.emotional, supportType: e.target.value } })}>
                    <option value="">Choose one</option>
                    <option>Peer conversation / social support</option>
                    <option>Information about resources</option>
                    <option>Help connecting to a licensed professional</option>
                    <option>Not sure yet</option>
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="emoLang" className={labelCls}>Preferred language for support</label>
                  <input id="emoLang" maxLength={80} className="input-field"
                    value={state.emotional.preferredLanguage}
                    onChange={(e) => setState({ ...state, emotional: { ...state.emotional, preferredLanguage: e.target.value } })}/>
                </div>
                <div className="flex flex-col gap-2">
                  <span className={labelCls}>Individual or group support?</span>
                  <div className="flex flex-wrap gap-4">
                    {['Individual', 'Group', 'Either'].map((v) => (
                      <label key={v} className="inline-flex items-center gap-2 text-ink">
                        <input type="radio" name="emoFormat" value={v}
                          checked={state.emotional.format === v}
                          onChange={() => setState({ ...state, emotional: { ...state.emotional, format: v } })} />
                        {v}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Life */}
          {isSelected('life-in-america') && (
            <div className={sectionCls}>
              <SectionHeading eyebrow="Life in America">What practical help do you need?</SectionHeading>
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <span className={labelCls}>Interests (select all that apply)</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {LIFE_INTERESTS.map((it) => (
                      <label key={it} className="inline-flex items-center gap-2 text-ink">
                        <input type="checkbox" checked={state.life.interests.includes(it)}
                          onChange={() => toggleLifeInterest(it)} />
                        {it}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="otherNeeds" className={labelCls}>Other practical needs</label>
                  <textarea id="otherNeeds" rows={3} maxLength={500} className="input-field"
                    value={state.life.otherNeeds}
                    onChange={(e) => setState({ ...state, life: { ...state.life, otherNeeds: e.target.value } })}/>
                </div>
              </div>
            </div>
          )}

          {/* Career */}
          {isSelected('career') && (
            <div className={sectionCls}>
              <SectionHeading eyebrow="Career Development">A few details about your work goals</SectionHeading>
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="careerExp" className={labelCls}>Previous professional experience</label>
                  <textarea id="careerExp" rows={3} maxLength={500} className="input-field"
                    placeholder="e.g. 8 years as a nurse, licensed in Ukraine; 3 years as a mechanic"
                    value={state.career.experience}
                    onChange={(e) => setState({ ...state, career: { ...state.career, experience: e.target.value } })}/>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="desiredProfession" className={labelCls}>Desired profession / direction</label>
                  <input id="desiredProfession" maxLength={200} className="input-field"
                    value={state.career.desiredProfession}
                    onChange={(e) => setState({ ...state, career: { ...state.career, desiredProfession: e.target.value } })}/>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="trainingNeeds" className={labelCls}>Training needs</label>
                  <input id="trainingNeeds" maxLength={200} className="input-field"
                    placeholder="e.g. resume, interviews, a certification, a specific trade"
                    value={state.career.trainingNeeds}
                    onChange={(e) => setState({ ...state, career: { ...state.career, trainingNeeds: e.target.value } })}/>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="employmentSituation" className={labelCls}>Current employment situation</label>
                  <select id="employmentSituation" className="input-field"
                    value={state.career.employmentSituation}
                    onChange={(e) => setState({ ...state, career: { ...state.career, employmentSituation: e.target.value } })}>
                    <option value="">Choose one</option>
                    <option>Not working yet</option>
                    <option>Working part-time</option>
                    <option>Working full-time but want to change direction</option>
                    <option>Self-employed</option>
                    <option>Other</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Start a Business */}
          {isSelected('start-business') && (
            <div className={sectionCls}>
              <SectionHeading eyebrow="Start a Business">About your business idea</SectionHeading>
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="sbCapital" className={labelCls}>Available startup capital</label>
                  <select id="sbCapital" className="input-field"
                    value={state.startBiz.capital}
                    onChange={(e) => setState({ ...state, startBiz: { ...state.startBiz, capital: e.target.value } })}>
                    <option value="">Prefer not to say</option>
                    {START_BIZ_CAPITAL.map((v) => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="sbExperience" className={labelCls}>Business experience</label>
                  <textarea id="sbExperience" rows={2} maxLength={500} className="input-field"
                    placeholder="e.g. owned a small cafe in Belarus for 5 years / no business experience yet"
                    value={state.startBiz.experience}
                    onChange={(e) => setState({ ...state, startBiz: { ...state.startBiz, experience: e.target.value } })}/>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="sbIndustry" className={labelCls}>Preferred industry</label>
                  <input id="sbIndustry" maxLength={200} className="input-field"
                    value={state.startBiz.industry}
                    onChange={(e) => setState({ ...state, startBiz: { ...state.startBiz, industry: e.target.value } })}/>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="sbIdea" className={labelCls}>Your business idea (one or two sentences)</label>
                  <textarea id="sbIdea" rows={3} maxLength={500} className="input-field"
                    value={state.startBiz.idea}
                    onChange={(e) => setState({ ...state, startBiz: { ...state.startBiz, idea: e.target.value } })}/>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="sbTimeline" className={labelCls}>Timeline to launch</label>
                  <select id="sbTimeline" className="input-field"
                    value={state.startBiz.timeline}
                    onChange={(e) => setState({ ...state, startBiz: { ...state.startBiz, timeline: e.target.value } })}>
                    <option value="">Choose one</option>
                    <option>Within 3 months</option>
                    <option>3–6 months</option>
                    <option>6–12 months</option>
                    <option>More than a year</option>
                    <option>Not sure</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Buy a Business */}
          {isSelected('buy-business') && (
            <div className={sectionCls}>
              <SectionHeading eyebrow="Buy a Business">About your acquisition goals</SectionHeading>
              <p className="rounded-xl bg-mist border border-line p-4 text-sm leading-[1.6] text-slate">
                Acquisition budget and ownership preference are two independent decisions. Choose what
                reflects your situation — we will not infer one from the other.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="bbLiquid" className={labelCls}>Available liquid capital</label>
                  <select id="bbLiquid" className="input-field"
                    value={state.buyBiz.liquidCapital}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, liquidCapital: e.target.value } })}>
                    <option value="">Prefer not to say</option>
                    {ACQUISITION_BUDGETS.map((v) => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="bbBudget" className={labelCls}>Total acquisition budget</label>
                  <select id="bbBudget" className="input-field"
                    value={state.buyBiz.acquisitionBudget}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, acquisitionBudget: e.target.value } })}>
                    <option value="">Prefer not to say</option>
                    {ACQUISITION_BUDGETS.map((v) => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="bbIndustry" className={labelCls}>Preferred industry</label>
                  <input id="bbIndustry" maxLength={200} className="input-field"
                    value={state.buyBiz.industry}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, industry: e.target.value } })}/>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="bbOwnership" className={labelCls}>Prior business ownership experience</label>
                  <select id="bbOwnership" className="input-field"
                    value={state.buyBiz.ownershipExperience}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, ownershipExperience: e.target.value } })}>
                    <option value="">Choose one</option>
                    <option>None</option>
                    <option>Some management experience</option>
                    <option>Owned a business before</option>
                    <option>Currently own a business</option>
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="bbOwnershipModel" className={labelCls}>Preferred ownership model</label>
                  <select id="bbOwnershipModel" className="input-field"
                    value={state.buyBiz.ownershipModel}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, ownershipModel: e.target.value } })}>
                    <option value="">Choose one</option>
                    {OWNERSHIP_MODELS.map((v) => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="bbIncome" className={labelCls}>Desired annual personal income</label>
                  <input id="bbIncome" maxLength={120} className="input-field"
                    placeholder="e.g. $80K; comfortable living; no preference"
                    value={state.buyBiz.desiredIncome}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, desiredIncome: e.target.value } })}/>
                </div>
                <div className="flex flex-col gap-2 md:col-span-2">
                  <label htmlFor="bbTimeline" className={labelCls}>Acquisition timeline</label>
                  <select id="bbTimeline" className="input-field"
                    value={state.buyBiz.acquisitionTimeline}
                    onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, acquisitionTimeline: e.target.value } })}>
                    <option value="">Choose one</option>
                    <option>Within 3 months</option>
                    <option>3–6 months</option>
                    <option>6–12 months</option>
                    <option>More than a year</option>
                    <option>Exploring only</option>
                  </select>
                </div>
              </div>

              <label className="mt-2 inline-flex items-start gap-3 text-ink">
                <input type="checkbox" className="mt-1" checked={state.buyBiz.e2Interest}
                  onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, e2Interest: e.target.checked } })} />
                <span className="text-sm">
                  <strong className="text-navy">Interested in general E-2 investor visa educational
                  information?</strong> BSUSA does not determine eligibility or provide legal advice. We
                  refer to independent licensed immigration attorneys.
                </span>
              </label>

              {state.buyBiz.e2Interest && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 bg-mist rounded-xl p-5 border border-line">
                  <div className="flex flex-col gap-2 md:col-span-2">
                    <p className="text-xs leading-[1.6] text-slate">
                      Educational information only — not legal advice, no promise of visa approval.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <label htmlFor="e2Citizenship" className={labelCls}>Country of citizenship</label>
                    <input id="e2Citizenship" maxLength={120} className="input-field"
                      value={state.buyBiz.e2Citizenship}
                      onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, e2Citizenship: e.target.value } })}/>
                  </div>
                  <div className="flex flex-col gap-2">
                    <label htmlFor="e2Residence" className={labelCls}>Current country of residence</label>
                    <input id="e2Residence" maxLength={120} className="input-field"
                      value={state.buyBiz.e2Residence}
                      onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, e2Residence: e.target.value } })}/>
                  </div>
                  <div className="flex flex-col gap-2 md:col-span-2">
                    <label htmlFor="e2Attorney" className={labelCls}>Have you already consulted an immigration attorney?</label>
                    <select id="e2Attorney" className="input-field"
                      value={state.buyBiz.e2AttorneyConsulted}
                      onChange={(e) => setState({ ...state, buyBiz: { ...state.buyBiz, e2AttorneyConsulted: e.target.value } })}>
                      <option value="">Choose one</option>
                      <option>Yes</option>
                      <option>No, but planning to</option>
                      <option>No</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Consent & submit */}
          <div className={sectionCls}>
            <SectionHeading eyebrow="Consent">Before you submit</SectionHeading>
            <label className="inline-flex items-start gap-3 text-ink">
              <input type="checkbox" className="mt-1" checked={state.consentPrivacy}
                onChange={(e) => setState({ ...state, consentPrivacy: e.target.checked })} />
              <span className="text-sm leading-[1.6]">
                I have read and agree to the <Link href="/privacy" className="font-bold text-navy underline decoration-red underline-offset-4">Privacy Policy</Link> and{' '}
                <Link href="/terms" className="font-bold text-navy underline decoration-red underline-offset-4">Terms of Service</Link>. *
              </span>
            </label>
            <label className="inline-flex items-start gap-3 text-ink">
              <input type="checkbox" className="mt-1" checked={state.consentContact}
                onChange={(e) => setState({ ...state, consentContact: e.target.checked })} />
              <span className="text-sm leading-[1.6]">
                I consent to BSUSA contacting me about this application using the contact method I
                selected above. BSUSA will not share my information with third parties without a specific
                further consent. *
              </span>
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
                  Submitting…
                </>
              ) : (
                'Submit application'
              )}
            </button>

            <p className="flex items-center gap-1.5 text-[11px] text-slate/80 leading-snug">
              <ShieldCheck className="w-[14px] h-[14px] shrink-0" aria-hidden="true" />
              BSUSA does not share applications with external professionals without your specific consent.
              We never send names, emails, assessment details, or financial information to advertising or
              analytics platforms.
            </p>
          </div>
        </form>
      </section>
    </>
  );
}

interface SubmitResultView {
  ok: boolean;
  previewOnly?: boolean;
}

function SuccessPanel({ previewOnly }: { previewOnly?: boolean }) {
  return (
    <>
      <Head>
        <title>Thank you — Better Start USA Foundation, Inc.</title>
        <meta name="robots" content="noindex" />
      </Head>
      <PageHero
        eyebrow="Thank you"
        title="We received your application."
        intro="A coordinator will follow up by email or phone within a few business days."
      />
      <section>
        <div className="container-page py-16 max-w-[720px] flex flex-col gap-6">
          <div className="bg-mist border border-line rounded-2xl p-7 flex gap-4 items-start">
            <CheckCircle2 className="w-8 h-8 text-red shrink-0" aria-hidden="true" />
            <div className="flex flex-col gap-2">
              <h2 className="text-xl font-extrabold text-navy">Your next steps</h2>
              <p className="text-base leading-relaxed text-slate">
                A BSUSA coordinator will review your application and contact you to arrange a first
                conversation. If you did not hear back within five business days, please check your spam
                folder or email <a href="mailto:info@betterstartusa.org" className="font-bold text-navy underline decoration-red underline-offset-4">info@betterstartusa.org</a>.
              </p>
              {previewOnly && (
                <p className="mt-2 text-sm text-slate bg-accent-tint/60 border border-accent/30 rounded-md px-3 py-2">
                  <strong className="text-navy">Preview mode:</strong> the submissions backend is not yet
                  configured in this environment. Your entry was not stored.
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/" className="btn-outline">Back to homepage</Link>
            <Link href="/programs" className="btn-navy">Explore programs</Link>
          </div>
        </div>
      </section>
    </>
  );
}
