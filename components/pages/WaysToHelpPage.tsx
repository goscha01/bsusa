import React from 'react';
import Link from 'next/link';
import { Heart, Users, HeartHandshake, ArrowRight } from 'lucide-react';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import { useDict, useLocaleHref } from '../../lib/i18n';

function SectionIcon({ children, onMist = false }: { children: React.ReactNode; onMist?: boolean }) {
  return (
    <span className={`w-[52px] h-[52px] rounded-full flex items-center justify-center ${onMist ? 'bg-white' : 'bg-accent-tint'}`}>
      {children}
    </span>
  );
}

export default function WaysToHelpPage() {
  const dict = useDict();
  const href = useLocaleHref();
  const t = dict.pages.waysToHelp;

  return (
    <>
      <SeoHead pagePath="/ways-to-help" title={t.title} description={t.description} />

      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro}>
        <nav aria-label="On this page" className="flex flex-wrap gap-3 pt-3.5">
          <Link href={href('/donate')} className="btn-primary">{t.donateCta}</Link>
          <Link href="#volunteer" className="btn-outline-light">{dict.common.nav.volunteer}</Link>
          <Link href="#partner" className="btn-outline-light">{dict.common.nav.partners}</Link>
        </nav>
      </PageHero>

      <section id="donate" className="scroll-mt-4">
        <div className="container-page py-[88px] flex flex-wrap items-start gap-x-[72px] gap-y-10">
          <div className="flex-[999_1_520px] min-w-0 flex flex-col gap-[18px]">
            <div className="flex items-center gap-3.5">
              <SectionIcon>
                <Heart className="w-[26px] h-[26px] text-red" aria-hidden="true" />
              </SectionIcon>
              <h2 className="text-4xl md:text-[40px] font-extrabold tracking-[-0.02em] text-navy">{t.donateHeading}</h2>
            </div>
            <p className="text-lg leading-[1.7]">{t.donateBody}</p>
          </div>
          <div className="flex-[1_1_340px] bg-navy text-white rounded-[20px] p-9 flex flex-col gap-4">
            <h3 className="text-[22px] font-extrabold">{t.giveNowHeading}</h3>
            <p className="leading-relaxed text-onnavy">
              {t.giveNowBody}
              <a href="mailto:donations@betterstartusa.org" className="underline hover:no-underline text-accent">
                donations@betterstartusa.org
              </a>
              .
            </p>
            <Link href={href('/donate')} className="btn-primary text-base py-4 mt-1.5">
              {t.donateCta}
              <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
            </Link>
            <div className="mt-2 rounded-xl border border-[#2A3F5F] bg-[#0B1A32] p-4 text-[13px] leading-relaxed text-[#C9D4E5]">
              <p>{t.taxNote}</p>
            </div>
          </div>
        </div>
      </section>

      <section id="volunteer" className="bg-mist scroll-mt-4">
        <div className="container-page py-[88px] flex flex-wrap items-start gap-x-16 gap-y-8">
          <div className="flex-[999_1_520px] min-w-0 flex flex-col gap-[18px]">
            <div className="flex items-center gap-3.5">
              <SectionIcon onMist>
                <Users className="w-[26px] h-[26px] text-red" aria-hidden="true" />
              </SectionIcon>
              <h2 className="text-4xl md:text-[40px] font-extrabold tracking-[-0.02em] text-navy">{t.volunteerHeading}</h2>
            </div>
            <p className="text-lg leading-[1.7]">{t.volunteerBody}</p>
            <div>
              <Link href={href('/volunteer')} className="btn-navy text-base py-4 inline-flex items-center gap-2">
                {t.volunteerCta}
                <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section id="partner" className="scroll-mt-4">
        <div className="container-page py-[88px] flex flex-wrap items-start gap-x-16 gap-y-8">
          <div className="flex-[999_1_520px] min-w-0 flex flex-col gap-[18px]">
            <div className="flex items-center gap-3.5">
              <SectionIcon>
                <HeartHandshake className="w-[26px] h-[26px] text-red" aria-hidden="true" />
              </SectionIcon>
              <h2 className="text-4xl md:text-[40px] font-extrabold tracking-[-0.02em] text-navy">{t.partnerHeading}</h2>
            </div>
            <p className="text-lg leading-[1.7]">{t.partnerBody}</p>
            <div>
              <Link href={href('/partners')} className="btn-outline text-base py-[14px] inline-flex items-center gap-2">
                {t.partnerCta}
                <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
