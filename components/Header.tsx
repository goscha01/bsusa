import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Menu, X, ChevronDown } from 'lucide-react';
import { LogoLockup } from './Logo';
import LocaleSwitcher from './LocaleSwitcher';
import {
  personalIntegrationPrograms,
  economicDevelopmentPrograms,
} from '../lib/programs';
import { useDict, useLocale, useLocaleHref, stripLocaleFromPath } from '../lib/i18n';

function navClass(active: boolean) {
  return `text-[15px] font-semibold py-3 border-b-2 transition-colors text-navy ${
    active ? 'border-accent' : 'border-transparent hover:text-navy-light'
  }`;
}

export default function Header() {
  const router = useRouter();
  const dict = useDict();
  const locale = useLocale();
  const href = useLocaleHref();
  const t = dict.common;
  const pLabels = dict.common.programLabels;
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isProgramsOpen, setIsProgramsOpen] = useState(false);

  // Normalize pathname to English equivalent for active-state matching.
  const basePath = stripLocaleFromPath(router.pathname);
  const programsActive = basePath.startsWith('/programs');
  const close = () => setIsMobileMenuOpen(false);
  const isHome = basePath === '/';

  const links = [
    { href: '/', label: t.nav.home, match: (p: string) => p === '/' },
    { href: '/about', label: t.nav.about, match: (p: string) => p.startsWith('/about') },
    { href: '/opportunities', label: t.nav.opportunities, match: (p: string) => p.startsWith('/opportunities') },
    { href: '/articles', label: t.nav.articles, match: (p: string) => p.startsWith('/articles') },
    { href: '/volunteer', label: t.nav.volunteer, match: (p: string) => p.startsWith('/volunteer') },
    { href: '/partners', label: t.nav.partners, match: (p: string) => p.startsWith('/partners') },
  ];

  return (
    <header className={isHome ? 'relative z-30 bg-transparent' : 'relative z-30 bg-white border-b border-line'}>
      <div className="container-page lg:pr-2 flex items-center justify-between gap-6 py-3.5">
        <Link href={href('/')} aria-label={t.nav.homeAriaLabel}>
          <LogoLockup />
        </Link>

        <nav aria-label="Main" className="hidden lg:flex items-center gap-5">
          <Link href={href('/')} className={navClass(basePath === '/')}>
            {t.nav.home}
          </Link>
          <Link href={href('/about')} className={navClass(basePath.startsWith('/about'))}>
            {t.nav.about}
          </Link>
          <div
            className="relative"
            onMouseEnter={() => setIsProgramsOpen(true)}
            onMouseLeave={() => setIsProgramsOpen(false)}
          >
            <button
              className={`${navClass(programsActive)} inline-flex items-center gap-1`}
              onClick={() => setIsProgramsOpen(!isProgramsOpen)}
              aria-haspopup="true"
              aria-expanded={isProgramsOpen}
            >
              {t.nav.programs}
              <ChevronDown className="w-4 h-4" />
            </button>
            {isProgramsOpen && (
              <div className="absolute left-0 top-full w-[420px] bg-white border border-line rounded-2xl shadow-lg py-3 z-20 grid grid-cols-2 gap-x-2">
                <div className="flex flex-col px-3">
                  <div className="eyebrow text-red px-2 pb-2">{t.nav.personalIntegration}</div>
                  {personalIntegrationPrograms.map((p) => (
                    <Link
                      key={p.href}
                      href={href(p.href)}
                      className="px-2 py-2 text-[14px] font-semibold text-ink hover:text-red rounded"
                    >
                      {pLabels[p.slug as keyof typeof pLabels] || p.label}
                    </Link>
                  ))}
                </div>
                <div className="flex flex-col px-3 border-l border-line">
                  <div className="eyebrow text-red px-2 pb-2">{t.nav.economicDevelopment}</div>
                  {economicDevelopmentPrograms.map((p) => (
                    <Link
                      key={p.href}
                      href={href(p.href)}
                      className="px-2 py-2 text-[14px] font-semibold text-ink hover:text-red rounded"
                    >
                      {pLabels[p.slug as keyof typeof pLabels] || p.label}
                    </Link>
                  ))}
                </div>
                <div className="col-span-2 border-t border-line mt-2 pt-2 px-5">
                  <Link href={href('/programs')} className="text-[13px] font-bold text-navy hover:text-red inline-flex items-center gap-1">
                    {t.nav.allPrograms}
                  </Link>
                </div>
              </div>
            )}
          </div>
          {links.slice(2).map((l) => (
            <Link key={l.href} href={href(l.href)} className={navClass(l.match(basePath))}>
              {l.label}
            </Link>
          ))}
          <Link
            href={href('/apply')}
            className={`text-[15px] font-semibold py-3 border-b-2 transition-colors text-navy ${
              basePath.startsWith('/apply') ? 'border-accent' : 'border-transparent hover:text-navy-light'
            }`}
          >
            {t.nav.apply}
          </Link>
          <LocaleSwitcher />
          <Link href={href('/donate')} className="btn-primary ml-1">
            {t.nav.donate}
          </Link>
        </nav>

        <button
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          className="lg:hidden text-navy p-2"
          aria-label={t.nav.mobileToggle}
          aria-expanded={isMobileMenuOpen}
        >
          {isMobileMenuOpen ? <X className="h-7 w-7" /> : <Menu className="h-7 w-7" />}
        </button>
      </div>

      {isMobileMenuOpen && (
        <nav aria-label="Mobile" className="lg:hidden border-t border-line bg-white">
          <div className="container-page py-3 flex flex-col">
            {links.slice(0, 2).map((l) => (
              <Link key={l.href} href={href(l.href)} onClick={close} className="py-3 text-base font-semibold text-ink hover:text-navy">
                {l.label}
              </Link>
            ))}
            <div className="pt-3 pb-1 eyebrow text-red">{t.nav.personalIntegration}</div>
            {personalIntegrationPrograms.map((p) => (
              <Link key={p.href} href={href(p.href)} onClick={close} className="py-2.5 pl-4 text-base font-semibold text-ink hover:text-navy">
                {pLabels[p.slug as keyof typeof pLabels] || p.label}
              </Link>
            ))}
            <div className="pt-3 pb-1 eyebrow text-red">{t.nav.economicDevelopment}</div>
            {economicDevelopmentPrograms.map((p) => (
              <Link key={p.href} href={href(p.href)} onClick={close} className="py-2.5 pl-4 text-base font-semibold text-ink hover:text-navy">
                {pLabels[p.slug as keyof typeof pLabels] || p.label}
              </Link>
            ))}
            {links.slice(2).map((l) => (
              <Link key={l.href} href={href(l.href)} onClick={close} className="py-3 text-base font-semibold text-ink hover:text-navy">
                {l.label}
              </Link>
            ))}
            <Link href={href('/apply')} onClick={close} className="py-3 text-base font-semibold text-ink hover:text-navy">
              {t.nav.apply}
            </Link>
            <LocaleSwitcher variant="stacked" onNavigate={close} />
            <div className="pt-4 mt-2 border-t border-line">
              <Link href={href('/donate')} onClick={close} className="btn-primary w-full">
                {t.nav.donate}
              </Link>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
