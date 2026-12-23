import React from 'react';
import Link from 'next/link';
import { Mail } from 'lucide-react';
import { LogoLockup } from './Logo';
import { useDict, useLocaleHref, interpolate } from '../lib/i18n';
import FloridaSolicitationDisclosure from './FloridaSolicitationDisclosure';

export default function Footer() {
  const dict = useDict();
  const href = useLocaleHref();
  const t = dict.common.footer;
  const pLabels = dict.common.programLabels;
  const year = new Date().getFullYear();
  const linkClass = 'text-[15px] text-[#C9D4E5] hover:text-white transition-colors';

  return (
    <footer className="bg-navy-dark text-white">
      <div className="container-page pt-16 pb-8 flex flex-col gap-10">
        <div className="flex flex-wrap gap-x-16 gap-y-10">
          <div className="flex-[2_1_340px] flex flex-col gap-5">
            <LogoLockup tone="dark" size={52} className="self-start" />
            <p className="max-w-[440px] text-[15px] leading-relaxed text-[#C9D4E5]">{t.intro}</p>
            <div>
              <Link href={href('/donate')} className="btn-donation">
                {dict.common.nav.donate}
              </Link>
            </div>
          </div>

          <div className="flex-[1_1_200px] flex flex-col gap-3.5">
            <h3 className="eyebrow text-accent mb-1">{dict.common.nav.personalIntegration}</h3>
            <Link href={href('/programs/english')} className={linkClass}>{pLabels.english}</Link>
            <Link href={href('/programs/emotional-support')} className={linkClass}>{pLabels['emotional-support']}</Link>
            <Link href={href('/programs/life-in-america')} className={linkClass}>{pLabels['life-in-america']}</Link>
            <h3 className="eyebrow text-accent mt-3 mb-1">{dict.common.nav.economicDevelopment}</h3>
            <Link href={href('/programs/career')} className={linkClass}>{pLabels.career}</Link>
            <Link href={href('/programs/start-business')} className={linkClass}>{pLabels['start-business']}</Link>
            <Link href={href('/programs/buy-business')} className={linkClass}>{pLabels['buy-business']}</Link>
          </div>

          <div className="flex-[1_1_200px] flex flex-col gap-3.5">
            <h3 className="eyebrow text-accent mb-1">{t.getInvolved}</h3>
            <Link href={href('/apply')} className={linkClass}>{t.applyProgram}</Link>
            <Link href={href('/opportunities')} className={linkClass}>{t.opportunitiesLink}</Link>
            <Link href={href('/volunteer')} className={linkClass}>{t.volunteerWithUs}</Link>
            <Link href={href('/partners')} className={linkClass}>{t.partnerWithUs}</Link>
            <Link href={href('/about')} className={linkClass}>{t.aboutMission}</Link>
            <Link href={href('/articles')} className={linkClass}>{t.articles}</Link>
            <Link href={href('/contact')} className={linkClass}>{t.contact}</Link>
            <a href="mailto:info@betterstartusa.org" className={`${linkClass} inline-flex items-center gap-2 mt-2`}>
              <Mail className="h-4 w-4 text-accent" /> info@betterstartusa.org
            </a>
          </div>
        </div>

        <div className="border-t border-[#2A3F5F] pt-6 flex flex-col gap-5 text-[13px] text-[#A9B6CA]">
          <div className="flex flex-wrap justify-between gap-x-6 gap-y-2">
            <span>{t.organization}</span>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              <Link href={href('/privacy')} className="hover:text-white underline">
                {t.privacy}
              </Link>
              <Link href={href('/terms')} className="hover:text-white underline">
                {t.terms}
              </Link>
              <Link href={`${href('/about')}#non-discrimination`} className="hover:text-white underline">
                {t.nonDiscrimination}
              </Link>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('bsusa:open-cookie-settings'));
                  }
                }}
                className="hover:text-white underline cursor-pointer text-[13px]"
              >
                {dict.cookies.footer.settingsLink}
              </button>
            </div>
          </div>

          <FloridaSolicitationDisclosure variant="footer" />

          <p className="text-center text-[#A9B6CA]">
            {interpolate(t.copyright, { year })}
          </p>
        </div>
      </div>
    </footer>
  );
}
