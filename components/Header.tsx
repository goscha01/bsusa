import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Menu, X, ChevronDown } from 'lucide-react';
import { LogoLockup } from './Logo';
import {
  personalIntegrationPrograms,
  economicDevelopmentPrograms,
} from '../lib/programs';

const links = [
  { href: '/', label: 'Home', match: (p: string) => p === '/' },
  { href: '/about', label: 'About', match: (p: string) => p.startsWith('/about') },
  { href: '/articles', label: 'Articles', match: (p: string) => p.startsWith('/articles') },
  { href: '/volunteer', label: 'Volunteer', match: (p: string) => p.startsWith('/volunteer') },
  { href: '/partners', label: 'Partners', match: (p: string) => p.startsWith('/partners') },
];

function navClass(active: boolean) {
  return `text-[15px] font-semibold py-3 border-b-2 transition-colors text-navy ${
    active ? 'border-accent' : 'border-transparent hover:text-navy-light'
  }`;
}

export default function Header() {
  const { pathname } = useRouter();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isProgramsOpen, setIsProgramsOpen] = useState(false);
  const programsActive = pathname.startsWith('/programs');
  const close = () => setIsMobileMenuOpen(false);

  const isHome = pathname === '/';
  return (
    <header className={isHome ? 'relative z-30 bg-transparent' : 'relative z-30 bg-white border-b border-line'}>
      <div className="container-page lg:pr-2 flex items-center justify-between gap-6 py-3.5">
        <Link href="/" aria-label="BSUSA home">
          <LogoLockup />
        </Link>

        <nav aria-label="Main" className="hidden lg:flex items-center gap-6">
          <Link href="/" className={navClass(pathname === '/')}>
            Home
          </Link>
          <Link href="/about" className={navClass(pathname.startsWith('/about'))}>
            About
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
              Programs
              <ChevronDown className="w-4 h-4" />
            </button>
            {isProgramsOpen && (
              <div className="absolute left-0 top-full w-[420px] bg-white border border-line rounded-2xl shadow-lg py-3 z-20 grid grid-cols-2 gap-x-2">
                <div className="flex flex-col px-3">
                  <div className="eyebrow text-red px-2 pb-2">Personal Integration</div>
                  {personalIntegrationPrograms.map((p) => (
                    <Link
                      key={p.href}
                      href={p.href}
                      className="px-2 py-2 text-[14px] font-semibold text-ink hover:text-red rounded"
                    >
                      {p.label}
                    </Link>
                  ))}
                </div>
                <div className="flex flex-col px-3 border-l border-line">
                  <div className="eyebrow text-red px-2 pb-2">Economic Development</div>
                  {economicDevelopmentPrograms.map((p) => (
                    <Link
                      key={p.href}
                      href={p.href}
                      className="px-2 py-2 text-[14px] font-semibold text-ink hover:text-red rounded"
                    >
                      {p.label}
                    </Link>
                  ))}
                </div>
                <div className="col-span-2 border-t border-line mt-2 pt-2 px-5">
                  <Link href="/programs" className="text-[13px] font-bold text-navy hover:text-red inline-flex items-center gap-1">
                    All programs →
                  </Link>
                </div>
              </div>
            )}
          </div>
          {links.slice(2).map((l) => (
            <Link key={l.href} href={l.href} className={navClass(l.match(pathname))}>
              {l.label}
            </Link>
          ))}
          <Link
            href="/apply"
            className={`text-[15px] font-semibold py-3 border-b-2 transition-colors text-navy ${
              pathname.startsWith('/apply') ? 'border-accent' : 'border-transparent hover:text-navy-light'
            }`}
          >
            Apply
          </Link>
          <Link href="/donate" className="btn-primary ml-1">
            Donate
          </Link>
        </nav>

        <button
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          className="lg:hidden text-navy p-2"
          aria-label="Toggle menu"
          aria-expanded={isMobileMenuOpen}
        >
          {isMobileMenuOpen ? <X className="h-7 w-7" /> : <Menu className="h-7 w-7" />}
        </button>
      </div>

      {isMobileMenuOpen && (
        <nav aria-label="Mobile" className="lg:hidden border-t border-line bg-white">
          <div className="container-page py-3 flex flex-col">
            {links.slice(0, 2).map((l) => (
              <Link key={l.href} href={l.href} onClick={close} className="py-3 text-base font-semibold text-ink hover:text-navy">
                {l.label}
              </Link>
            ))}
            <div className="pt-3 pb-1 eyebrow text-red">Personal Integration</div>
            {personalIntegrationPrograms.map((p) => (
              <Link key={p.href} href={p.href} onClick={close} className="py-2.5 pl-4 text-base font-semibold text-ink hover:text-navy">
                {p.label}
              </Link>
            ))}
            <div className="pt-3 pb-1 eyebrow text-red">Economic Development</div>
            {economicDevelopmentPrograms.map((p) => (
              <Link key={p.href} href={p.href} onClick={close} className="py-2.5 pl-4 text-base font-semibold text-ink hover:text-navy">
                {p.label}
              </Link>
            ))}
            {links.slice(2).map((l) => (
              <Link key={l.href} href={l.href} onClick={close} className="py-3 text-base font-semibold text-ink hover:text-navy">
                {l.label}
              </Link>
            ))}
            <Link href="/apply" onClick={close} className="py-3 text-base font-semibold text-ink hover:text-navy">
              Apply
            </Link>
            <div className="pt-4 mt-2 border-t border-line">
              <Link href="/donate" onClick={close} className="btn-primary w-full">
                Donate
              </Link>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
