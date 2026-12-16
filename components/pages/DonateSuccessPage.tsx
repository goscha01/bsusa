import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Heart, Mail, Loader2, AlertCircle } from 'lucide-react';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import FloridaSolicitationDisclosure from '../FloridaSolicitationDisclosure';
import {
  hasFiredCompletion,
  markFiredCompletion,
  trackDonationCompleted,
  trackDonationSubscriptionStarted,
  trackOrganizationDonationCompleted,
} from '../../lib/analytics';
import type { ContributionType, DonorType, Frequency } from '../../lib/donation';
import { useDict, useLocaleHref } from '../../lib/i18n';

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

export default function DonateSuccessPage() {
  const router = useRouter();
  const dict = useDict();
  const href = useLocaleHref();
  const t = dict.pages.donate.success;

  const [state, setState] = useState<VerifyState>('loading');
  const [donorType, setDonorType] = useState<DonorType | null>(null);
  const [contributionType, setContributionType] = useState<ContributionType | null>(null);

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
        if (data.verified) {
          if (!hasFiredCompletion(sid)) {
            const freq: Frequency = data.isSubscription ? 'monthly' : 'one_time';
            const amountCents = typeof data.amountTotal === 'number' ? data.amountTotal : undefined;
            const dt = data.donorType ?? undefined;
            const ct = data.contributionType ?? undefined;
            trackDonationCompleted({
              transactionId: sid,
              amountCents,
              frequency: freq,
              donorType: dt,
              contributionType: ct,
            });
            if (dt === 'organization') {
              trackOrganizationDonationCompleted({
                transactionId: sid,
                amountCents,
                frequency: freq,
                contributionType: ct,
              });
            }
            if (data.isSubscription) {
              trackDonationSubscriptionStarted({
                transactionId: sid,
                amountCents,
                donorType: dt,
                contributionType: ct,
              });
            }
            markFiredCompletion(sid);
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

  return (
    <>
      <SeoHead pagePath="/donate/success" title={t.title} description={t.heroIntro} noindex />

      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro} />

      <section>
        <div className="container-page py-[72px] max-w-[760px] flex flex-col gap-5">
          <div className="flex items-center gap-3.5">
            <span className="w-[52px] h-[52px] rounded-full bg-accent-tint flex items-center justify-center">
              <Heart className="w-[26px] h-[26px] text-red" aria-hidden="true" />
            </span>
          </div>

          {state === 'loading' && (
            <div className="rounded-xl bg-mist border border-line p-4 text-[13px] leading-relaxed text-slate flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <div>
                <strong>{t.verifyingTitle}</strong> — {t.verifyingBody}
              </div>
            </div>
          )}
          {state === 'failed' && (
            <div className="rounded-xl bg-mist border border-line p-4 text-[13px] leading-relaxed text-slate flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <strong>{t.failTitle}</strong> — {t.failBody}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <h2 className="text-2xl font-extrabold text-navy">{t.whatNextHeading}</h2>
            <p className="text-[17px] leading-[1.7] text-slate">{t.whatNextBody}</p>
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="text-2xl font-extrabold text-navy">{t.shareHeading}</h2>
            <p className="text-[17px] leading-[1.7] text-slate">{t.shareBody}</p>
          </div>

          <div className="flex flex-wrap gap-3 pt-3">
            <Link href={href('/programs')} className="btn-primary">{t.exploreCta}</Link>
            <Link href={href('/donate')} className="btn-outline">{t.donateMore}</Link>
            <Link href={href('/contact')} className="btn-outline">
              <Mail className="w-4 h-4" aria-hidden="true" />
              {t.contactCta}
            </Link>
          </div>

          <FloridaSolicitationDisclosure variant="body" className="mt-6" />
        </div>
      </section>
    </>
  );
}
