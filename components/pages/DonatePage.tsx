import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  Heart,
  Banknote,
  Building2,
  Repeat,
  ShieldCheck,
  ExternalLink,
  ArrowRight,
} from 'lucide-react';
import PageHero from '../PageHero';
import DonationForm from '../DonationForm';
import EmailCopy from '../EmailCopy';
import VideoSection from '../VideoSection';
import SeoHead from '../SeoHead';
import FloridaSolicitationDisclosure from '../FloridaSolicitationDisclosure';
import type { Attribution, DonorType } from '../../lib/donation';
import { useDict, useLocale, useLocaleHref } from '../../lib/i18n';

const ATTRIBUTION_STORAGE_KEY = 'bsusa_donation_attribution';

function readAttributionFromQuery(query: Record<string, string | string[] | undefined>): Attribution {
  const pick = (k: string): string | undefined => {
    const raw = query[k];
    if (!raw) return undefined;
    const s = Array.isArray(raw) ? raw[0] : raw;
    const trimmed = String(s).trim();
    if (!trimmed) return undefined;
    return trimmed.slice(0, 100);
  };
  return {
    utmSource: pick('utm_source'),
    utmMedium: pick('utm_medium'),
    utmCampaign: pick('utm_campaign'),
    utmContent: pick('utm_content'),
    utmTerm: pick('utm_term'),
    gclid: pick('gclid'),
  };
}

function mergeAttribution(persisted: Attribution | null, fromUrl: Attribution): Attribution {
  const has = (a: Attribution) =>
    !!(a.utmSource || a.utmMedium || a.utmCampaign || a.utmContent || a.utmTerm || a.gclid);
  if (has(fromUrl)) return fromUrl;
  return persisted ?? {};
}

const ICONS = [Banknote, Repeat, Building2];

export default function DonatePage() {
  const router = useRouter();
  const dict = useDict();
  const locale = useLocale();
  const href = useLocaleHref();
  const t = dict.pages.donate;

  const [initialDonorType, setInitialDonorType] = useState<DonorType>('individual');
  const [attribution, setAttribution] = useState<Attribution>({});

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;

    const donor = typeof q.donor === 'string' ? q.donor.toLowerCase() : '';
    if (donor === 'organization' || donor === 'business' || donor === 'corporate' || donor === 'org') {
      setInitialDonorType('organization');
    }

    const fromUrl = readAttributionFromQuery(q);
    let persisted: Attribution | null = null;
    try {
      const raw = window.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
      if (raw) persisted = JSON.parse(raw) as Attribution;
    } catch {
      persisted = null;
    }
    const merged = mergeAttribution(persisted, fromUrl);
    setAttribution(merged);
    try {
      if (Object.values(merged).some(Boolean)) {
        window.sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(merged));
      }
    } catch {
      /* ignore */
    }
  }, [router.isReady, router.query]);

  return (
    <>
      <SeoHead pagePath="/donate" title={t.title} description={t.description} />

      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro}>
        <nav aria-label={t.navAria} className="flex flex-wrap gap-3 pt-3.5">
          <a href="#give" className="btn-donation">{t.navGive}</a>
          <a href="#tax" className="btn-outline-light">{t.navTax}</a>
          <a href="#rights" className="btn-outline-light">{t.navRights}</a>
        </nav>
      </PageHero>

      <section id="give" className="scroll-mt-4">
        <div className="container-page py-[88px] flex flex-wrap items-start gap-x-[72px] gap-y-10">
          <div className="flex-[999_1_520px] min-w-0 flex flex-col gap-6">
            <div className="flex items-center gap-3.5">
              <span className="w-[52px] h-[52px] rounded-full bg-accent-tint flex items-center justify-center">
                <Heart className="w-[26px] h-[26px] text-red" aria-hidden="true" />
              </span>
              <h2 className="text-4xl md:text-[40px] font-extrabold tracking-[-0.02em] text-navy">
                {t.whatHeading}
              </h2>
            </div>
            <p className="text-lg leading-[1.7]">{t.whatBody}</p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              {t.uses.map((u) => (
                <li key={u.title} className="bg-mist rounded-2xl p-5 flex flex-col gap-1.5 border-t-4 border-red">
                  <h3 className="text-base font-extrabold text-navy">{u.title}</h3>
                  <p className="text-[14px] leading-relaxed text-slate">{u.text}</p>
                </li>
              ))}
            </ul>

            <div className="pt-6 flex flex-col gap-4">
              <h3 className="text-2xl font-extrabold text-navy">{t.waysHeading}</h3>
              <ul className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {t.ways.map((m, i) => {
                  const Icon = ICONS[i] || Banknote;
                  return (
                    <li key={m.title} className="bg-white border border-line rounded-2xl p-5 flex flex-col gap-2">
                      <Icon className="w-6 h-6 text-red" aria-hidden="true" />
                      <h4 className="text-[17px] font-extrabold text-navy">{m.title}</h4>
                      <p className="text-[14px] leading-relaxed text-slate">{m.text}</p>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="pt-6 flex flex-col gap-3 bg-mist rounded-2xl p-6 border border-line">
              <h3 className="text-xl font-extrabold text-navy inline-flex items-center gap-2">
                <Building2 className="w-5 h-5 text-red" aria-hidden="true" /> {t.corpHeading}
              </h3>
              <p className="text-[15px] leading-relaxed text-slate">
                {t.corpBodyPrefix}
                <strong>{t.corpBodyBusiness}</strong>
                {t.corpBodyMid}
                <Link href={`${href('/partners')}?category=major-gift`} className="underline font-semibold text-navy">
                  {t.corpBodyLink}
                </Link>
                {t.corpBodySuffix}
              </p>
            </div>
          </div>

          <aside className="flex-[1_1_340px] bg-navy text-white rounded-[20px] p-9 flex flex-col gap-4 sticky top-6">
            <h3 className="text-[22px] font-extrabold">{t.giveOnlineHeading}</h3>

            <DonationForm
              key={initialDonorType}
              initialDonorType={initialDonorType}
              attribution={{ ...attribution, locale } as any}
            />

            <div className="pt-3 border-t border-[#2A3F5F] text-[13px] leading-relaxed text-onnavy flex flex-col gap-2">
              <p>{t.checkPrompt}</p>
              <EmailCopy
                email="donations@betterstartusa.org"
                subject="Donation"
                contactHref={href('/contact?topic=donation')}
              />
            </div>

            <Link
              href="#rights"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent underline underline-offset-4 hover:text-white"
            >
              {t.donorRightsLink}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </aside>
        </div>
      </section>

      <VideoSection
        src="/bsusa-fundraising.mp4"
        eyebrow={t.video.eyebrow}
        heading={t.video.heading}
        body={t.video.body}
        cta={{ href: `${href('/donate')}#give`, label: t.video.ctaLabel }}
        bg="bg-white"
        orientation="vertical"
      />

      <section id="tax" className="bg-mist scroll-mt-4">
        <div className="container-page py-[72px] flex flex-wrap items-start gap-x-[72px] gap-y-8">
          <div className="flex-[999_1_520px] min-w-0 flex flex-col gap-4">
            <div className="flex items-center gap-3.5">
              <span className="w-[52px] h-[52px] rounded-full bg-white flex items-center justify-center">
                <ShieldCheck className="w-[26px] h-[26px] text-red" aria-hidden="true" />
              </span>
              <h2 className="text-3xl md:text-[34px] font-extrabold tracking-[-0.02em] text-navy">
                {t.taxHeading}
              </h2>
            </div>
            <p className="text-[17px] leading-[1.7]">{t.taxBody}</p>
          </div>
          <dl className="flex-[1_1_300px] bg-white rounded-2xl p-6 border border-line flex flex-col gap-3 text-[14px]">
            <TaxField label={t.taxLegalLabel} value={t.taxLegalValue} />
            <TaxField label={t.taxEinLabel} value={t.taxEinValue} />
            <TaxField label={t.taxStatusLabel} value={t.taxStatusValue} />
            <TaxField label={t.taxStateLabel} value={t.taxStateValue} />
          </dl>
        </div>
        <div className="container-page pb-[32px]">
          <FloridaSolicitationDisclosure variant="body" className="max-w-[900px] mx-auto" />
        </div>
      </section>

      <section id="rights" className="scroll-mt-4">
        <div className="container-page py-[72px] flex flex-col gap-5 max-w-[760px]">
          <h2 className="text-3xl md:text-[34px] font-extrabold tracking-[-0.02em] text-navy">
            {t.rightsHeading}
          </h2>
          <p className="text-[17px] leading-[1.7]">{t.rightsBody}</p>
          <a
            href="https://501c3.help/donor/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 self-start btn-outline text-base py-3.5"
          >
            {t.rightsLink}
            <ExternalLink className="w-[18px] h-[18px]" aria-hidden="true" />
          </a>
          <p className="text-[14px] leading-relaxed text-slate">
            {t.rightsFootnotePrefix}
            <a href="mailto:donations@betterstartusa.org" className="underline font-semibold text-navy">
              donations@betterstartusa.org
            </a>
            {t.rightsFootnoteSuffix}
          </p>
        </div>
      </section>

      <section className="bg-navy text-white">
        <div className="container-page py-14 flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-[560px]">
            <h2 className="text-2xl md:text-[28px] font-extrabold">{t.otherWaysHeading}</h2>
            <p className="text-onnavy leading-relaxed pt-2">{t.otherWaysBody}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href={`${href('/ways-to-help')}#volunteer`} className="btn-outline-light">{t.volunteerCta}</Link>
            <Link href={`${href('/ways-to-help')}#partner`} className="btn-outline-light">{t.partnerCta}</Link>
          </div>
        </div>
      </section>
    </>
  );
}

function TaxField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="font-semibold text-slate">{label}</dt>
      <dd className="text-navy font-bold text-right">{value}</dd>
    </div>
  );
}
