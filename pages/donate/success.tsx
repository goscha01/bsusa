import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Heart, Mail, Loader2, AlertCircle } from 'lucide-react';
import PageHero from '../../components/PageHero';
import {
  trackDonationCompleted,
  trackDonationSubscriptionStarted,
  trackOrganizationDonationCompleted,
} from '../../lib/analytics';
import type { ContributionType, DonorType, Frequency } from '../../lib/donation';

type VerifyState = 'loading' | 'verified' | 'pending' | 'failed';

interface VerifyResponse {
  verified?: boolean;
  isSubscription?: boolean;
  mode?: 'payment' | 'subscription';
  amountTotal?: number;
  donorType?: DonorType | null;
  contributionType?: ContributionType | null;
  acknowledgmentStatus?: string | null;
}

/**
 * A2–A4:
 * - Server-side payment-status verification: we call GET /session/{id} on the
 *   donation API, which retrieves the Stripe Checkout Session from Stripe
 *   and returns a `verified: boolean` without exposing PII.
 * - donation_completed GTM event fires only after `verified === true`.
 * - sessionStorage per-session flag prevents duplicate conversion events
 *   if the user refreshes or hits browser back/forward.
 */
export default function DonateSuccess() {
  const router = useRouter();
  const [state, setState] = useState<VerifyState>('loading');
  const [donorType, setDonorType] = useState<DonorType | null>(null);
  const [contributionType, setContributionType] = useState<ContributionType | null>(null);
  const [acknowledgmentStatus, setAcknowledgmentStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!router.isReady) return;
    const sid = typeof router.query.session_id === 'string' ? router.query.session_id : '';
    const apiBase = process.env.NEXT_PUBLIC_DONATION_API_URL;

    if (!sid) {
      setState('pending');
      return;
    }
    if (!apiBase) {
      setState('pending');
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${apiBase}/session/${encodeURIComponent(sid)}`);
        if (cancelled) return;
        if (!res.ok) {
          setState('failed');
          return;
        }
        const data: VerifyResponse = await res.json();
        if (cancelled) return;
        if (data.donorType) setDonorType(data.donorType);
        if (data.contributionType) setContributionType(data.contributionType);
        if (data.acknowledgmentStatus) setAcknowledgmentStatus(data.acknowledgmentStatus);
        if (data.verified) {
          const firedKey = `bsusa_gtm_donation_completed_${sid}`;
          try {
            if (typeof window !== 'undefined' && !window.sessionStorage.getItem(firedKey)) {
              const freq: Frequency = data.isSubscription ? 'monthly' : 'one_time';
              const amountCents = typeof data.amountTotal === 'number' ? data.amountTotal : undefined;
              const dt = data.donorType ?? undefined;
              const ct = data.contributionType ?? undefined;
              trackDonationCompleted({
                sessionId: sid,
                amountCents,
                frequency: freq,
                donorType: dt,
                contributionType: ct,
              });
              if (dt === 'organization') {
                trackOrganizationDonationCompleted({
                  sessionId: sid,
                  amountCents,
                  frequency: freq,
                  contributionType: ct,
                });
              }
              if (data.isSubscription) {
                trackDonationSubscriptionStarted({
                  sessionId: sid,
                  amountCents,
                  donorType: dt,
                  contributionType: ct,
                });
              }
              window.sessionStorage.setItem(firedKey, '1');
            }
          } catch {
            // If sessionStorage is unavailable (private browsing quirks),
            // skip the event rather than risk double-firing.
          }
          setState('verified');
        } else {
          setState('pending');
        }
      } catch {
        if (!cancelled) setState('failed');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [router.isReady, router.query.session_id]);

  const isOrg = donorType === 'organization';
  const isSponsorship = contributionType === 'corporate_sponsorship';
  const pendingReview = acknowledgmentStatus === 'pending_review';

  return (
    <>
      <Head>
        <title>Thank you for your gift — Better Start USA Foundation, Inc.</title>
        <meta name="robots" content="noindex" />
        <meta
          name="description"
          content="Your donation to Better Start USA Foundation has been received. 501(c)(3), EIN 43-2597508. Receipt sent via email."
        />
      </Head>

      <PageHero
        eyebrow="Thank you"
        title={isOrg ? 'Your corporate gift was received' : 'Your gift was received'}
        intro={
          isOrg
            ? "Thank you for supporting adult education for immigrants and refugees. An acknowledgment letter will arrive by email."
            : "Your donation funds workshops, bus passes, translation of diplomas, and filing fees that help newcomers get started."
        }
      />

      <section>
        <div className="container-page py-[72px] max-w-[760px] flex flex-col gap-5">
          <div className="flex items-center gap-3.5">
            <span className="w-[52px] h-[52px] rounded-full bg-accent-tint flex items-center justify-center">
              <Heart className="w-[26px] h-[26px] text-red" aria-hidden="true" />
            </span>
            <h2 className="text-3xl md:text-[34px] font-extrabold tracking-[-0.02em] text-navy">
              You should see a receipt in your inbox soon.
            </h2>
          </div>

          {state === 'loading' && (
            <div className="rounded-xl bg-mist border border-line p-4 text-[13px] leading-relaxed text-slate flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              Confirming your donation with Stripe…
            </div>
          )}
          {state === 'pending' && (
            <div className="rounded-xl bg-mist border border-line p-4 text-[13px] leading-relaxed text-slate flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                Your payment is being processed. If you don&apos;t receive a receipt within an hour,
                email <a className="underline font-semibold text-navy" href="mailto:info@betterstartusa.org?subject=Donation status">info@betterstartusa.org</a>.
              </span>
            </div>
          )}
          {state === 'failed' && (
            <div className="rounded-xl bg-mist border border-line p-4 text-[13px] leading-relaxed text-slate flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                We couldn&apos;t confirm the donation status automatically, but you should still
                receive a Stripe receipt. If not, email{' '}
                <a className="underline font-semibold text-navy" href="mailto:info@betterstartusa.org?subject=Donation status">info@betterstartusa.org</a>.
              </span>
            </div>
          )}

          {isOrg && state === 'verified' && (
            <div className="rounded-xl border border-line bg-white p-5 text-[14px] leading-relaxed text-slate flex flex-col gap-2">
              <p className="font-semibold text-navy text-[15px]">What happens next</p>
              {pendingReview || isSponsorship ? (
                <p>
                  Because you indicated this contribution involves benefits to the donor, a BSUSA staff
                  member will review and email a sponsorship acknowledgment to the address on file,
                  describing any goods or services provided and the deductible portion. If you need the
                  letter urgently, write{' '}
                  <a className="underline font-semibold text-navy" href="mailto:donations@betterstartusa.org">donations@betterstartusa.org</a>.
                </p>
              ) : (
                <p>
                  A branded PDF acknowledgment issued in your organization&apos;s legal name will arrive by
                  email at the acknowledgment address you provided. If it doesn&apos;t arrive within an
                  hour (check spam), write{' '}
                  <a className="underline font-semibold text-navy" href="mailto:donations@betterstartusa.org">donations@betterstartusa.org</a>.
                </p>
              )}
            </div>
          )}

          <p className="text-[17px] leading-[1.7]">
            Better Start USA Foundation, Inc. is recognized by the IRS as a tax-exempt public
            charity under Section 501(c)(3) of the Internal Revenue Code (classification
            170(b)(1)(A)(vi)). Contributions are deductible under IRC §170, to the extent allowed
            by law and reduced by the fair-market value of any goods or services provided. Please
            keep this receipt for your tax records. For monthly donations, you can manage or cancel
            your gift any time via the link in your receipt email, or email{' '}
            <a href="mailto:info@betterstartusa.org?subject=Monthly donation" className="underline font-semibold text-navy">
              info@betterstartusa.org
            </a>
            .
          </p>
          <div className="flex flex-wrap gap-3 pt-3">
            <Link href="/" className="btn-primary">Back to the homepage</Link>
            <Link href="/ways-to-help#volunteer" className="btn-outline">Volunteer with us</Link>
            <a href="mailto:info@betterstartusa.org" className="btn-outline">
              <Mail className="w-4 h-4" aria-hidden="true" />
              Questions? Email us
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
