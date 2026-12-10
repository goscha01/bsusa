import React, { useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import PageHero from '../../components/PageHero';
import { programs } from '../../lib/programs';
import { submitForm } from '../../lib/submissions';

interface VolunteerFormState {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  background: string;
  languages: string;
  interests: string[];
  availability: string;
  consent: boolean;
  website: string; // honeypot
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
  state: '',
  background: '',
  languages: '',
  interests: [],
  availability: '',
  consent: false,
  website: '',
  idempotencyKey: '',
};

const labelCls = 'text-sm font-bold text-navy';
const sectionCls = 'bg-white border border-line rounded-2xl p-6 md:p-8 flex flex-col gap-5';

export default function Volunteer() {
  const [state, setState] = useState<VolunteerFormState>(() => ({ ...EMPTY, idempotencyKey: makeIdempotencyKey() }));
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
    if (state.website) { setDone({}); return; }
    if (!state.firstName || !state.lastName || !state.email) {
      setError('Please fill in your name and email.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!state.consent) {
      setError('Please acknowledge the consent item.');
      return;
    }
    setSubmitting(true);
    try {
      // Send the full shape including honeypot + idempotencyKey; backend
      // enforces both.
      const res = await submitForm('volunteer', state);
      if (res.preview) { setDone({ previewOnly: true }); return; }
      if (!res.ok) {
        setError(
          res.error === 'service_unavailable'
            ? 'Our submissions service is temporarily unavailable. Please email info@betterstartusa.org and we will follow up.'
            : 'Something went wrong. Please try again or email info@betterstartusa.org.'
        );
        return;
      }
      setDone({});
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <>
        <Head>
          <title>Thank you — Better Start USA Foundation, Inc.</title>
          <meta name="robots" content="noindex" />
        </Head>
        <PageHero
          eyebrow="Thank you"
          title="Thank you for volunteering."
          intro="A BSUSA coordinator will follow up by email within a few business days to discuss next steps."
        />
        <section>
          <div className="container-page py-16 max-w-[720px] flex flex-col gap-6">
            <div className="bg-mist border border-line rounded-2xl p-7 flex gap-4 items-start">
              <CheckCircle2 className="w-8 h-8 text-red shrink-0" aria-hidden="true" />
              <p className="text-base leading-relaxed text-slate">
                If you did not hear back within five business days, please email{' '}
                <a href="mailto:info@betterstartusa.org" className="font-bold text-navy underline decoration-red underline-offset-4">info@betterstartusa.org</a>.
              </p>
            </div>
            {done.previewOnly && (
              <p className="text-sm text-slate bg-accent-tint/60 border border-accent/30 rounded-md px-3 py-2">
                <strong className="text-navy">Preview mode:</strong> the submissions backend is not
                configured; your entry was not stored.
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <Link href="/" className="btn-outline">Back to homepage</Link>
            </div>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <Head>
        <title>Volunteer — Better Start USA Foundation, Inc.</title>
        <meta
          name="description"
          content="Volunteer with BSUSA: mentoring, English instruction, career guidance, trade workshops, peer support, and community partnerships."
        />
      </Head>

      <PageHero
        eyebrow="Volunteer"
        title="Help a newcomer get started"
        intro="Mentors, English instructors, career advisors, small business advisors, workshop hosts, and more. One hour a week is enough to make a difference."
      />

      <section>
        <form onSubmit={onSubmit} className="container-page py-12 md:py-16 flex flex-col gap-8 max-w-[880px]">
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={state.website}
            onChange={(e) => setState({ ...state, website: e.target.value })}
            aria-hidden="true" className="hidden" />

          <div className={sectionCls}>
            <div className="eyebrow text-red">Contact information</div>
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
                <input id="email" type="email" required maxLength={254} className="input-field"
                  value={state.email} onChange={(e) => setState({ ...state, email: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="phone" className={labelCls}>Phone <span className="text-slate font-normal">(optional)</span></label>
                <input id="phone" type="tel" maxLength={40} className="input-field" value={state.phone}
                  onChange={(e) => setState({ ...state, phone: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="city" className={labelCls}>City</label>
                <input id="city" maxLength={80} className="input-field" value={state.city}
                  onChange={(e) => setState({ ...state, city: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="state" className={labelCls}>State</label>
                <input id="state" maxLength={80} className="input-field" value={state.state}
                  onChange={(e) => setState({ ...state, state: e.target.value })} />
              </div>
            </div>
          </div>

          <div className={sectionCls}>
            <div className="eyebrow text-red">Your background</div>
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <label htmlFor="background" className={labelCls}>Professional background</label>
                <textarea id="background" rows={3} maxLength={700} className="input-field"
                  placeholder="e.g. 15 years as an electrician; retired teacher; HR manager; small business owner"
                  value={state.background}
                  onChange={(e) => setState({ ...state, background: e.target.value })}/>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="languages" className={labelCls}>Languages you speak</label>
                <input id="languages" maxLength={200} className="input-field"
                  placeholder="e.g. English, Russian, Spanish"
                  value={state.languages}
                  onChange={(e) => setState({ ...state, languages: e.target.value })}/>
              </div>
              <div className="flex flex-col gap-2">
                <span className={labelCls}>Programs of interest</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {programs.map((p) => (
                    <label key={p.slug} className="inline-flex items-center gap-2 text-ink">
                      <input type="checkbox" checked={state.interests.includes(p.slug)}
                        onChange={() => toggleInterest(p.slug)} />
                      <span>{p.label}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="availability" className={labelCls}>Availability</label>
                <input id="availability" maxLength={200} className="input-field"
                  placeholder="e.g. 1 hour a week, weekday evenings; occasional Saturday workshops"
                  value={state.availability}
                  onChange={(e) => setState({ ...state, availability: e.target.value })}/>
              </div>
            </div>
          </div>

          <div className={sectionCls}>
            <label className="inline-flex items-start gap-3 text-ink">
              <input type="checkbox" className="mt-1" checked={state.consent}
                onChange={(e) => setState({ ...state, consent: e.target.checked })} />
              <span className="text-sm leading-[1.6]">
                I agree to the <Link href="/privacy" className="font-bold text-navy underline decoration-red underline-offset-4">Privacy Policy</Link>{' '}
                and consent to BSUSA contacting me about volunteering. *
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
                'Submit volunteer application'
              )}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
