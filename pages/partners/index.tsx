import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import PageHero from '../../components/PageHero';
import { submitForm } from '../../lib/submissions';
import { trackMajorGiftInquirySubmitted, trackPartnerInquiry } from '../../lib/analytics';

type PartnerCategory = 'partnership' | 'major-gift';

interface PartnerFormState {
  organization: string;
  contactName: string;
  email: string;
  phone: string;
  website: string;
  partnerType: string;
  services: string;
  cooperation: string;
  // Major-gift-only fields. Always present in state so the DynamoDB record
  // shape is stable; only submitted/validated when category === 'major-gift'.
  category: PartnerCategory;
  giftAmountBand: string;
  giftPaymentMethod: string;
  giftBenefits: string;
  consent: boolean;
  hp: string; // honeypot (not labelled "website" to avoid confusion with legitimate field)
  idempotencyKey: string;
}

const GIFT_AMOUNT_BANDS = [
  'Less than $10,000',
  '$10,000–$24,999',
  '$25,000–$49,999',
  '$50,000–$99,999',
  '$100,000 or more',
  'Multi-year commitment',
];

const GIFT_PAYMENT_METHODS = [
  'ACH / bank transfer',
  'Wire transfer',
  'Donor-advised fund',
  'Check',
  'Appreciated securities / stock',
  'Credit card',
  'Other — please describe',
];

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const EMPTY: PartnerFormState = {
  organization: '',
  contactName: '',
  email: '',
  phone: '',
  website: '',
  partnerType: '',
  services: '',
  cooperation: '',
  category: 'partnership',
  giftAmountBand: '',
  giftPaymentMethod: '',
  giftBenefits: '',
  consent: false,
  hp: '',
  idempotencyKey: '',
};

const PARTNER_TYPES = [
  'Employer / hiring partner',
  'Training provider / school',
  'Community or faith organization',
  'Legal services (immigration, business, employment)',
  'Mental health provider',
  'Business broker',
  'Financial services (banking, lending, accounting)',
  'Other',
];

const labelCls = 'text-sm font-bold text-navy';
const sectionCls = 'bg-white border border-line rounded-2xl p-6 md:p-8 flex flex-col gap-5';

export default function Partners() {
  const router = useRouter();
  const [state, setState] = useState<PartnerFormState>(() => ({ ...EMPTY, idempotencyKey: makeIdempotencyKey() }));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ previewOnly?: boolean } | null>(null);

  useEffect(() => {
    if (!router.isReady) return;
    const raw = router.query.category;
    const cat = typeof raw === 'string' ? raw.toLowerCase() : '';
    if (cat === 'major-gift' || cat === 'major_gift' || cat === 'majorgift') {
      setState((s) => (s.category === 'major-gift' ? s : { ...s, category: 'major-gift' }));
    }
  }, [router.isReady, router.query.category]);

  const isMajorGift = state.category === 'major-gift';

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || done) return;
    setError(null);
    if (state.hp) { setDone({}); return; }
    if (!state.organization || !state.contactName || !state.email) {
      setError('Please fill in your organization, contact name, and email.');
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
      const res = await submitForm('partner', state);
      if (res.preview) {
        if (isMajorGift) trackMajorGiftInquirySubmitted(); else trackPartnerInquiry();
        setDone({ previewOnly: true });
        return;
      }
      if (!res.ok) {
        setError(
          res.error === 'service_unavailable'
            ? 'Our submissions service is temporarily unavailable. Please email info@betterstartusa.org and we will follow up.'
            : 'Something went wrong. Please try again or email info@betterstartusa.org.'
        );
        return;
      }
      if (isMajorGift) trackMajorGiftInquirySubmitted(); else trackPartnerInquiry();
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
          title="Thank you for your interest."
          intro="A BSUSA representative will follow up by email within a few business days."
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
        <title>
          {isMajorGift
            ? 'Major-gift inquiry — Better Start USA Foundation, Inc.'
            : 'Partner with BSUSA — Better Start USA Foundation, Inc.'}
        </title>
        <meta
          name="description"
          content={
            isMajorGift
              ? 'Inquire about a major gift, multi-year commitment, sponsorship package, or wire transfer to Better Start USA Foundation. EIN 43-2597508.'
              : 'Professional and organizational partnerships: employers, training providers, community organizations, independent legal and mental health providers, financial services, and business brokers.'
          }
        />
      </Head>

      <PageHero
        eyebrow={isMajorGift ? 'Major gifts' : 'Partners'}
        title={isMajorGift ? 'Major-gift inquiry' : 'Partner with BSUSA'}
        intro={
          isMajorGift
            ? 'For contributions above $10,000, multi-year pledges, sponsorship packages, and wire transfers. A BSUSA representative will follow up by email to arrange paperwork and any sponsorship benefits.'
            : 'Employers, training providers, community organizations, and independent licensed professionals who serve the same participants we do.'
        }
      />

      <section>
        <div className="container-page py-10 max-w-[880px]">
          {isMajorGift ? (
            <div className="rounded-xl bg-accent-tint/60 border border-accent/40 p-5 text-sm leading-[1.6] text-slate">
              <strong className="text-navy">About major gifts:</strong> Gifts above $10,000, multi-year pledges,
              donor-advised fund distributions, stock transfers, and sponsorship packages are handled outside
              Stripe. A BSUSA representative will respond by email to arrange the appropriate paperwork and
              discuss any benefits associated with a sponsorship. BSUSA is a 501(c)(3) public charity, EIN
              43-2597508.
            </div>
          ) : (
            <div className="rounded-xl bg-mist border border-line p-5 text-sm leading-[1.6] text-slate">
              <strong className="text-navy">A note on how BSUSA works with partners:</strong> BSUSA does not
              pay for referrals and does not accept commissions on transactions. Participant information is
              only shared with a partner when the participant gives specific consent for that referral.
            </div>
          )}
        </div>
      </section>

      <section>
        <form onSubmit={onSubmit} className="container-page pb-12 md:pb-16 flex flex-col gap-8 max-w-[880px]">
          <input type="text" name="hp" tabIndex={-1} autoComplete="off" value={state.hp}
            onChange={(e) => setState({ ...state, hp: e.target.value })}
            aria-hidden="true" className="hidden" />

          <div className={sectionCls}>
            <div className="eyebrow text-red">Organization &amp; contact</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="flex flex-col gap-2 md:col-span-2">
                <label htmlFor="organization" className={labelCls}>Organization *</label>
                <input id="organization" required maxLength={200} className="input-field"
                  value={state.organization}
                  onChange={(e) => setState({ ...state, organization: e.target.value })} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="contactName" className={labelCls}>Contact name *</label>
                <input id="contactName" required maxLength={120} className="input-field"
                  value={state.contactName}
                  onChange={(e) => setState({ ...state, contactName: e.target.value })} />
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
                <label htmlFor="website" className={labelCls}>Website <span className="text-slate font-normal">(optional)</span></label>
                <input id="website" type="url" maxLength={200} className="input-field" value={state.website}
                  onChange={(e) => setState({ ...state, website: e.target.value })} />
              </div>
            </div>
          </div>

          {isMajorGift ? (
            <div className={sectionCls}>
              <div className="eyebrow text-red">Gift details</div>
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="giftAmountBand" className={labelCls}>Indicative amount</label>
                  <select id="giftAmountBand" className="input-field" value={state.giftAmountBand}
                    onChange={(e) => setState({ ...state, giftAmountBand: e.target.value })}>
                    <option value="">Select a range</option>
                    {GIFT_AMOUNT_BANDS.map((v) => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="giftPaymentMethod" className={labelCls}>Preferred payment method</label>
                  <select id="giftPaymentMethod" className="input-field" value={state.giftPaymentMethod}
                    onChange={(e) => setState({ ...state, giftPaymentMethod: e.target.value })}>
                    <option value="">Select a method</option>
                    {GIFT_PAYMENT_METHODS.map((v) => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="giftBenefits" className={labelCls}>
                    Sponsorship benefits sought <span className="text-slate font-normal">(optional)</span>
                  </label>
                  <textarea id="giftBenefits" rows={3} maxLength={700} className="input-field"
                    placeholder="e.g. logo placement, naming of a workshop series, event recognition — or leave blank for a pure charitable contribution with no donor benefits."
                    value={state.giftBenefits}
                    onChange={(e) => setState({ ...state, giftBenefits: e.target.value })}/>
                  <p className="text-xs text-slate leading-relaxed">
                    If any goods, services, advertising, or other benefits are provided in return, BSUSA will
                    issue a sponsorship acknowledgment describing those benefits and the deductible portion.
                    Leave this field empty for a pure charitable contribution.
                  </p>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="cooperation" className={labelCls}>
                    Anything else we should know <span className="text-slate font-normal">(optional)</span>
                  </label>
                  <textarea id="cooperation" rows={3} maxLength={700} className="input-field"
                    placeholder="Timing, board requirements, specific programs to designate, etc."
                    value={state.cooperation}
                    onChange={(e) => setState({ ...state, cooperation: e.target.value })}/>
                </div>
              </div>
            </div>
          ) : (
            <div className={sectionCls}>
              <div className="eyebrow text-red">Professional services</div>
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="partnerType" className={labelCls}>Partner type</label>
                  <select id="partnerType" className="input-field" value={state.partnerType}
                    onChange={(e) => setState({ ...state, partnerType: e.target.value })}>
                    <option value="">Choose one</option>
                    {PARTNER_TYPES.map((v) => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="services" className={labelCls}>Services your organization offers</label>
                  <textarea id="services" rows={3} maxLength={700} className="input-field"
                    value={state.services}
                    onChange={(e) => setState({ ...state, services: e.target.value })}/>
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="cooperation" className={labelCls}>Proposed cooperation</label>
                  <textarea id="cooperation" rows={3} maxLength={700} className="input-field"
                    placeholder="e.g. receiving BSUSA referrals; hiring from our training programs; co-hosting workshops"
                    value={state.cooperation}
                    onChange={(e) => setState({ ...state, cooperation: e.target.value })}/>
                </div>
              </div>
            </div>
          )}

          <div className={sectionCls}>
            <label className="inline-flex items-start gap-3 text-ink">
              <input type="checkbox" className="mt-1" checked={state.consent}
                onChange={(e) => setState({ ...state, consent: e.target.checked })} />
              <span className="text-sm leading-[1.6]">
                I agree to the <Link href="/privacy" className="font-bold text-navy underline decoration-red underline-offset-4">Privacy Policy</Link>{' '}
                and consent to BSUSA contacting me about partnership discussions. *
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
                isMajorGift ? 'Submit major-gift inquiry' : 'Submit partner inquiry'
              )}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
