import React, { useEffect, useState } from 'react';
import Head from 'next/head';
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
import PageHero from '../../components/PageHero';
import DonationForm from '../../components/DonationForm';
import EmailCopy from '../../components/EmailCopy';
import VideoSection from '../../components/VideoSection';
import type { Attribution, DonorType } from '../../lib/donation';

const uses = [
  { title: 'Workshop materials', text: 'Tools, safety gear, and consumables for a hands-on trade workshop.' },
  { title: 'Transportation', text: 'Bus passes so a participant can get to an interview, a job site, or a class.' },
  { title: 'Business filing fees', text: 'State registration, licensing, and permit fees to help a newcomer get legal.' },
  { title: 'Document translation', text: 'Certified translation of diplomas, licenses, and other records needed for work.' },
];

const giveMethods = [
  {
    icon: Banknote,
    title: 'One-time gift',
    text: 'Any amount helps. Email us for check or bank transfer details.',
  },
  {
    icon: Repeat,
    title: 'Recurring monthly',
    text: 'Monthly giving lets us plan workshops and commit to participants.',
  },
  {
    icon: Building2,
    title: 'Employer matching & in-kind',
    text: 'Corporate match programs, donated materials, or pro bono services are welcome.',
  },
];

const ATTRIBUTION_STORAGE_KEY = 'bsusa_donation_attribution';

function readAttributionFromQuery(query: Record<string, string | string[] | undefined>): Attribution {
  const pick = (k: string): string | undefined => {
    const raw = query[k];
    if (!raw) return undefined;
    const s = Array.isArray(raw) ? raw[0] : raw;
    const trimmed = String(s).trim();
    if (!trimmed) return undefined;
    // Cap each value at 100 chars — enough for legit campaign names, bounded for Stripe metadata.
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
  // URL values win over persisted — a fresh campaign click should replace stale attribution.
  const has = (a: Attribution) =>
    !!(a.utmSource || a.utmMedium || a.utmCampaign || a.utmContent || a.utmTerm || a.gclid);
  if (has(fromUrl)) return fromUrl;
  return persisted ?? {};
}

export default function Donate() {
  const router = useRouter();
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
      // ignore private-browsing restrictions
    }
  }, [router.isReady, router.query]);

  return (
    <>
      <Head>
        <title>Donate — Better Start USA Foundation, Inc.</title>
        <meta
          name="description"
          content="Donate to Better Start USA Foundation, Inc., a 501(c)(3) nonprofit providing adult education to immigrants and refugees in the United States. EIN 43-2597508."
        />
      </Head>

      <PageHero
        eyebrow="Support our work"
        title="Donate"
        intro="Your gift funds the small, concrete things our programs run on — a bus pass to an interview, a translation of a diploma, a filing fee for a first business."
      >
        <nav aria-label="On this page" className="flex flex-wrap gap-3 pt-3.5">
          <a href="#give" className="btn-primary">How to give</a>
          <a href="#tax" className="btn-outline-light">Tax-deductibility</a>
          <a href="#rights" className="btn-outline-light">Your rights as a donor</a>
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
                What your gift funds
              </h2>
            </div>
            <p className="text-lg leading-[1.7]">
              Better Start USA Foundation runs adult education for immigrants and refugees: workshops on
              American life and work, career guidance, hands-on trade training, and small business support.
              Donations go directly to program costs — not overhead campaigns.
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              {uses.map((u) => (
                <li key={u.title} className="bg-mist rounded-2xl p-5 flex flex-col gap-1.5 border-t-4 border-red">
                  <h3 className="text-base font-extrabold text-navy">{u.title}</h3>
                  <p className="text-[14px] leading-relaxed text-slate">{u.text}</p>
                </li>
              ))}
            </ul>

            <div className="pt-6 flex flex-col gap-4">
              <h3 className="text-2xl font-extrabold text-navy">Ways to give</h3>
              <ul className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {giveMethods.map((m) => (
                  <li key={m.title} className="bg-white border border-line rounded-2xl p-5 flex flex-col gap-2">
                    <m.icon className="w-6 h-6 text-red" aria-hidden="true" />
                    <h4 className="text-[17px] font-extrabold text-navy">{m.title}</h4>
                    <p className="text-[14px] leading-relaxed text-slate">{m.text}</p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-6 flex flex-col gap-3 bg-mist rounded-2xl p-6 border border-line">
              <h3 className="text-xl font-extrabold text-navy inline-flex items-center gap-2">
                <Building2 className="w-5 h-5 text-red" aria-hidden="true" /> Corporate giving & major gifts
              </h3>
              <p className="text-[15px] leading-relaxed text-slate">
                Select <strong>Business</strong> in the giving form to contribute as a company — we&apos;ll collect
                the organization&apos;s legal name, mailing address, and acknowledgment email, and issue an
                acknowledgment letter in your company&apos;s name. Contributions above $10,000, multi-year
                pledges, sponsorship packages, and wire transfers are handled through a{' '}
                <Link href="/partners?category=major-gift" className="underline font-semibold text-navy">
                  major-gift inquiry
                </Link>
                .
              </p>
            </div>
          </div>

          <aside className="flex-[1_1_340px] bg-navy text-white rounded-[20px] p-9 flex flex-col gap-4 sticky top-6">
            <h3 className="text-[22px] font-extrabold">Give online</h3>

            {/* key remounts the form when ?donor=organization flips the initial type
                after router hydration — useState(initialDonorType) only reads on mount. */}
            <DonationForm
              key={initialDonorType}
              initialDonorType={initialDonorType}
              attribution={attribution}
            />

            <div className="pt-3 border-t border-[#2A3F5F] text-[13px] leading-relaxed text-onnavy flex flex-col gap-2">
              <p>Prefer check or bank transfer? Our email:</p>
              <EmailCopy
                email="donations@betterstartusa.org"
                subject="Donation"
                contactHref="/contact?topic=donation"
              />
            </div>

            <Link
              href="#rights"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent underline underline-offset-4 hover:text-white"
            >
              Your rights as a donor
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </aside>
        </div>
      </section>

      <VideoSection
        src="/bsusa-fundraising.mp4"
        eyebrow="Message from our president"
        heading="Education creates opportunity."
        body="A short note from Georgiy Sayapin, President of Better Start USA Foundation, on what your gift makes possible — bus passes to interviews, translated diplomas, filing fees for a first business."
        cta={{ href: '/donate#give', label: 'Support our work' }}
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
                Tax-deductibility
              </h2>
            </div>
            <p className="text-[17px] leading-[1.7]">
              Better Start USA Foundation, Inc. is recognized by the IRS as a tax-exempt public
              charity under Section 501(c)(3) of the Internal Revenue Code, classified under
              170(b)(1)(A)(vi). Contributions are deductible under IRC Section 170, to the extent
              allowed by law. For sponsorship arrangements involving advertising, event entry,
              or other benefits, only the portion exceeding the fair-market value of those
              benefits is deductible. Donors should consult their own tax advisor for guidance
              on a specific contribution.
            </p>
          </div>
          <dl className="flex-[1_1_300px] bg-white rounded-2xl p-6 border border-line flex flex-col gap-3 text-[14px]">
            <div className="flex justify-between gap-4">
              <dt className="font-semibold text-slate">Legal name</dt>
              <dd className="text-navy font-bold text-right">Better Start USA Foundation, Inc.</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-semibold text-slate">EIN</dt>
              <dd className="text-navy font-bold">43-2597508</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-semibold text-slate">Federal tax status</dt>
              <dd className="text-navy font-bold text-right">501(c)(3) public charity</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-semibold text-slate">State of incorporation</dt>
              <dd className="text-navy font-bold">Florida</dd>
            </div>
          </dl>
        </div>
      </section>

      <section id="rights" className="scroll-mt-4">
        <div className="container-page py-[72px] flex flex-col gap-5 max-w-[760px]">
          <h2 className="text-3xl md:text-[34px] font-extrabold tracking-[-0.02em] text-navy">
            Your rights as a donor
          </h2>
          <p className="text-[17px] leading-[1.7]">
            We follow the Donor Bill of Rights — a standard set of principles developed by the
            nonprofit sector covering how your gift is used, how your information is kept, and how
            we communicate with you. Rather than publishing our own version, we point donors to the
            authoritative reference maintained by 501c3.help:
          </p>
          <a
            href="https://501c3.help/donor/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 self-start btn-outline text-base py-3.5"
          >
            Read the Donor Bill of Rights at 501c3.help
            <ExternalLink className="w-[18px] h-[18px]" aria-hidden="true" />
          </a>
          <p className="text-[14px] leading-relaxed text-slate">
            Questions about how your gift is used, or to request not to be contacted again, email{' '}
            <a href="mailto:donations@betterstartusa.org" className="underline font-semibold text-navy">
              donations@betterstartusa.org
            </a>
            .
          </p>
        </div>
      </section>

      <section className="bg-navy text-white">
        <div className="container-page py-14 flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-[560px]">
            <h2 className="text-2xl md:text-[28px] font-extrabold">Other ways to help</h2>
            <p className="text-onnavy leading-relaxed pt-2">
              Not in a position to give right now? You can still help a newcomer get started.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/ways-to-help#volunteer" className="btn-primary">Volunteer</Link>
            <Link href="/ways-to-help#partner" className="btn-outline-light">Partner with us</Link>
          </div>
        </div>
      </section>
    </>
  );
}
