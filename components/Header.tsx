import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ChevronDown } from 'lucide-react';
import { LogoLockup } from './Logo';
import LocaleSwitcher from './LocaleSwitcher';
import { useDict, useLocaleHref, stripLocaleFromPath } from '../lib/i18n';
import {
  getInvolvedDropdown,
  moreDropdown,
  programsDropdown,
  navLabel,
} from '../lib/navigation';

type OpenMenu = null | 'programs' | 'getInvolved' | 'mobilePrograms' | 'mobileMore';

function linkClass(active: boolean, extra = '') {
  return [
    'text-[15px] font-semibold text-navy transition-colors inline-flex items-center gap-1',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-dark focus-visible:ring-offset-2 rounded-sm',
    active ? 'border-b-2 border-accent' : 'border-b-2 border-transparent hover:text-navy-light',
    extra,
  ]
    .filter(Boolean)
    .join(' ');
}

function mobileTabClass(active: boolean) {
  // Natural-width button; the mobile nav uses *compact* locale-specific
  // labels (nav.*Short). `whitespace-nowrap` is the invariant that enforces
  // "no mid-word wrap". Font + padding step down at narrow widths so the
  // longest EN label ("Opportunities" = 13ch) still fits at 320px.
  return [
    'inline-flex items-center justify-center gap-0.5 min-h-[44px] px-1.5 py-1',
    'text-[12px] max-[360px]:text-[11px] leading-[1.15] font-semibold text-navy text-center whitespace-nowrap',
    'rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-dark',
    active ? 'border-b-2 border-accent' : 'border-b-2 border-transparent',
  ].join(' ');
}

export default function Header() {
  const router = useRouter();
  const dict = useDict();
  const href = useLocaleHref();
  const t = dict.common;
  const programLabels = dict.common.programLabels;
  const basePath = stripLocaleFromPath(router.pathname);

  const [open, setOpen] = useState<OpenMenu>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  // Holds the last focus-returning trigger so we can restore focus when the
  // user dismisses a dropdown.
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  const programsActive = basePath.startsWith('/programs');
  const getInvolvedActive = basePath.startsWith('/volunteer') || basePath.startsWith('/partners');
  const moreActive =
    basePath.startsWith('/about') ||
    basePath.startsWith('/articles') ||
    basePath.startsWith('/contact') ||
    getInvolvedActive;

  const closeAll = useCallback(
    (returnFocus = false) => {
      setOpen(null);
      if (returnFocus && lastTriggerRef.current) {
        lastTriggerRef.current.focus();
      }
    },
    [],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') closeAll(true);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeAll]);

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (!rootRef.current) return;
      if (!(e.target instanceof Node)) return;
      if (!rootRef.current.contains(e.target)) setOpen(null);
    }
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    const handler = () => closeAll();
    router.events.on('routeChangeStart', handler);
    return () => router.events.off('routeChangeStart', handler);
  }, [router.events, closeAll]);

  const programsPanelId = useId();
  const getInvolvedPanelId = useId();
  const mobileProgramsPanelId = useId();
  const mobileMorePanelId = useId();

  const donateCta = (compact = false) => (
    <Link
      href={href('/donate')}
      aria-label={t.nav.donate}
      className={
        compact
          ? 'btn-donation text-[14px] px-4 py-[9px] min-h-[40px] whitespace-nowrap'
          : 'btn-donation px-5 py-[10px] min-h-[44px] text-[15px] whitespace-nowrap'
      }
      onClick={() => closeAll()}
    >
      {compact
        ? ((t.nav as unknown as Record<string, string>).donateShort ?? t.nav.donate)
        : t.nav.donate}
    </Link>
  );

  function makeHoverProps(key: Exclude<OpenMenu, null>) {
    return {
      onMouseEnter: () => setOpen(key),
      onMouseLeave: () => setOpen((cur) => (cur === key ? null : cur)),
    };
  }

  function toggleMobile(
    key: 'mobilePrograms' | 'mobileMore',
    e: React.MouseEvent<HTMLButtonElement>,
  ) {
    lastTriggerRef.current = e.currentTarget;
    setOpen((cur) => (cur === key ? null : key));
  }

  function renderPrimaryNav(idSuffix: string) {
    return (
      <>
        <div className="relative" {...makeHoverProps('programs')}>
          <button
            type="button"
            className={`${linkClass(programsActive)} py-3 px-1`}
            onClick={(e) => {
              lastTriggerRef.current = e.currentTarget;
              setOpen(open === 'programs' ? null : 'programs');
            }}
            aria-haspopup="menu"
            aria-expanded={open === 'programs'}
            aria-controls={`${programsPanelId}-${idSuffix}`}
          >
            {t.nav.programs}
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          </button>
          {open === 'programs' && (
            <div
              id={`${programsPanelId}-${idSuffix}`}
              role="menu"
              aria-label={t.nav.programs}
              className="absolute left-0 top-full mt-0 w-[min(540px,calc(100vw-24px))] bg-white border border-line rounded-2xl shadow-lg py-4 z-30 grid grid-cols-1 sm:grid-cols-2 gap-x-2"
            >
              <div className="flex flex-col px-3">
                <div className="eyebrow text-red px-2 pb-2">{t.nav.personalIntegration}</div>
                {programsDropdown.personal.map((p) => (
                  <Link
                    key={p.href}
                    href={href(p.href)}
                    onClick={() => closeAll()}
                    role="menuitem"
                    className="px-2 py-2 text-[14px] font-semibold text-ink hover:text-red rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-dark"
                  >
                    {programLabels[p.slug as keyof typeof programLabels] || p.label}
                  </Link>
                ))}
              </div>
              <div className="flex flex-col px-3 sm:border-l sm:border-line">
                <div className="eyebrow text-red px-2 pb-2">{t.nav.economicDevelopment}</div>
                {programsDropdown.economic.map((p) => (
                  <Link
                    key={p.href}
                    href={href(p.href)}
                    onClick={() => closeAll()}
                    role="menuitem"
                    className="px-2 py-2 text-[14px] font-semibold text-ink hover:text-red rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-dark"
                  >
                    {programLabels[p.slug as keyof typeof programLabels] || p.label}
                  </Link>
                ))}
              </div>
              <div className="col-span-1 sm:col-span-2 border-t border-line mt-2 pt-2 px-5">
                <Link
                  href={href(programsDropdown.all.href)}
                  onClick={() => closeAll()}
                  role="menuitem"
                  className="text-[13px] font-bold text-navy hover:text-red inline-flex items-center gap-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-dark rounded-sm"
                >
                  {t.nav.allPrograms}
                </Link>
              </div>
            </div>
          )}
        </div>

        <Link
          href={href('/opportunities')}
          onClick={() => closeAll()}
          className={`${linkClass(basePath.startsWith('/opportunities'))} py-3 px-1`}
        >
          {t.nav.opportunities}
        </Link>
        <Link
          href={href('/about')}
          onClick={() => closeAll()}
          className={`${linkClass(basePath.startsWith('/about'))} py-3 px-1`}
        >
          {t.nav.about}
        </Link>

        <div className="relative" {...makeHoverProps('getInvolved')}>
          <button
            type="button"
            className={`${linkClass(getInvolvedActive)} py-3 px-1`}
            onClick={(e) => {
              lastTriggerRef.current = e.currentTarget;
              setOpen(open === 'getInvolved' ? null : 'getInvolved');
            }}
            aria-haspopup="menu"
            aria-expanded={open === 'getInvolved'}
            aria-controls={`${getInvolvedPanelId}-${idSuffix}`}
          >
            {navLabel(dict, 'getInvolved')}
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          </button>
          {open === 'getInvolved' && (
            <div
              id={`${getInvolvedPanelId}-${idSuffix}`}
              role="menu"
              aria-label={navLabel(dict, 'getInvolved')}
              className="absolute right-0 top-full mt-0 w-[220px] bg-white border border-line rounded-2xl shadow-lg py-2 z-30 flex flex-col"
            >
              {getInvolvedDropdown.items.map((item) => (
                <Link
                  key={item.href}
                  href={href(item.href)}
                  onClick={() => closeAll()}
                  role="menuitem"
                  className="px-4 py-2 text-[14px] font-semibold text-ink hover:text-red rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-dark"
                >
                  {navLabel(dict, item.key)}
                </Link>
              ))}
            </div>
          )}
        </div>

        <Link
          href={href('/apply')}
          onClick={() => closeAll()}
          className={`${linkClass(basePath.startsWith('/apply'))} py-3 px-1`}
        >
          {t.nav.apply}
        </Link>
      </>
    );
  }

  return (
    <header
      ref={rootRef}
      className="sticky top-0 z-40 bg-white border-b border-line"
    >
      {/* ============ Desktop (xl+) — single row ============
          We gate the single-row desktop layout on xl (1280+) rather than lg,
          because RU / ES labels at 1024 overflow the row. Smaller screens
          fall through to the tablet two-row layout. */}
      <div className="hidden xl:block">
        <div className="container-page flex items-center gap-6 py-3">
          <Link
            href={href('/')}
            aria-label={t.nav.homeAriaLabel}
            onClick={() => closeAll()}
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-dark focus-visible:ring-offset-2 rounded-sm"
          >
            <LogoLockup />
          </Link>
          <nav aria-label="Main" className="flex-1 flex items-center justify-end gap-5">
            {renderPrimaryNav('xl')}
            <div className="pl-2">
              <LocaleSwitcher />
            </div>
            {donateCta()}
          </nav>
        </div>
      </div>

      {/* ============ Tablet (md..xl) — two rows ============ */}
      <div className="hidden md:block xl:hidden">
        <div className="container-page flex items-center justify-between gap-4 py-3">
          <Link
            href={href('/')}
            aria-label={t.nav.homeAriaLabel}
            onClick={() => closeAll()}
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-dark rounded-sm"
          >
            <LogoLockup size={46} />
          </Link>
          <div className="flex items-center gap-3">
            <LocaleSwitcher />
            {donateCta()}
          </div>
        </div>
        <div className="container-page border-t border-line">
          <nav
            aria-label="Main"
            className="flex items-center justify-center flex-wrap gap-6 min-[1024px]:gap-8 py-1"
          >
            {renderPrimaryNav('md')}
          </nav>
        </div>
      </div>

      {/* ============ Mobile (<md) — compact two rows with inline panel ============
          `container-page` is overridden with tighter padding so the logo +
          lang + donate row fits at 320px without horizontal overflow. */}
      <div className="md:hidden">
        <div className="mx-auto max-w-[1200px] px-3 flex items-center justify-between gap-2 py-3">
          <Link
            href={href('/')}
            aria-label={t.nav.homeAriaLabel}
            onClick={() => closeAll()}
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-dark rounded-sm"
          >
            <LogoLockup size={32} />
          </Link>
          <div className="flex items-center gap-1.5">
            <LocaleSwitcher />
            {donateCta(true)}
          </div>
        </div>
        <div className="mx-auto max-w-[1200px] px-2 border-t border-line">
          {/* Centered compact nav group. Content-based widths (no flex-1
              distribution). Responsive gap widens with viewport. */}
          <nav
            aria-label="Main"
            className="flex items-stretch justify-center flex-wrap gap-2 min-[360px]:gap-3 min-[480px]:gap-5 py-1"
          >
            <button
              type="button"
              onClick={(e) => toggleMobile('mobilePrograms', e)}
              aria-expanded={open === 'mobilePrograms'}
              aria-haspopup="menu"
              aria-controls={mobileProgramsPanelId}
              aria-label={t.nav.programs}
              className={mobileTabClass(programsActive)}
            >
              {(t.nav as unknown as Record<string, string>).programsShort ?? t.nav.programs}
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                  open === 'mobilePrograms' ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            <Link
              href={href('/opportunities')}
              onClick={() => closeAll()}
              aria-label={t.nav.opportunities}
              className={mobileTabClass(basePath.startsWith('/opportunities'))}
            >
              {(t.nav as unknown as Record<string, string>).opportunitiesShort ?? t.nav.opportunities}
            </Link>
            <Link
              href={href('/apply')}
              onClick={() => closeAll()}
              aria-label={t.nav.apply}
              className={mobileTabClass(basePath.startsWith('/apply'))}
            >
              {(t.nav as unknown as Record<string, string>).applyShort ?? t.nav.apply}
            </Link>
            <button
              type="button"
              onClick={(e) => toggleMobile('mobileMore', e)}
              aria-expanded={open === 'mobileMore'}
              aria-haspopup="menu"
              aria-controls={mobileMorePanelId}
              aria-label={navLabel(dict, 'more')}
              className={mobileTabClass(moreActive)}
            >
              {(t.nav as unknown as Record<string, string>).moreShort ?? navLabel(dict, 'more')}
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                  open === 'mobileMore' ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          </nav>
        </div>

        {/* Inline expandable panel directly below the nav row. Max height
            is viewport-constrained; the inner list scrolls when necessary. */}
        {open === 'mobilePrograms' && (
          <div
            id={mobileProgramsPanelId}
            role="menu"
            aria-label={t.nav.programs}
            className="border-t border-line bg-white shadow-lg"
          >
            <div
              className="container-page py-3 overflow-y-auto overscroll-contain"
              style={{ maxHeight: 'calc(100vh - 148px)' }}
            >
              <div className="eyebrow text-red pb-1">{t.nav.personalIntegration}</div>
              <ul className="flex flex-col pb-3">
                {programsDropdown.personal.map((p) => (
                  <li key={p.href}>
                    <Link
                      href={href(p.href)}
                      onClick={() => closeAll()}
                      role="menuitem"
                      className="block py-2.5 px-1 text-[15px] font-semibold text-ink hover:text-red focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-dark rounded-sm"
                    >
                      {programLabels[p.slug as keyof typeof programLabels] || p.label}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="eyebrow text-red pb-1 pt-1 border-t border-line">
                {t.nav.economicDevelopment}
              </div>
              <ul className="flex flex-col pb-2">
                {programsDropdown.economic.map((p) => (
                  <li key={p.href}>
                    <Link
                      href={href(p.href)}
                      onClick={() => closeAll()}
                      role="menuitem"
                      className="block py-2.5 px-1 text-[15px] font-semibold text-ink hover:text-red focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-dark rounded-sm"
                    >
                      {programLabels[p.slug as keyof typeof programLabels] || p.label}
                    </Link>
                  </li>
                ))}
              </ul>
              <Link
                href={href(programsDropdown.all.href)}
                onClick={() => closeAll()}
                role="menuitem"
                className="block pt-2 border-t border-line text-[13px] font-bold text-navy underline underline-offset-4 decoration-red"
              >
                {t.nav.allPrograms}
              </Link>
            </div>
          </div>
        )}

        {open === 'mobileMore' && (
          <div
            id={mobileMorePanelId}
            role="menu"
            aria-label={navLabel(dict, 'more')}
            className="border-t border-line bg-white shadow-lg"
          >
            <div
              className="container-page py-3 overflow-y-auto overscroll-contain"
              style={{ maxHeight: 'calc(100vh - 148px)' }}
            >
              <ul className="flex flex-col">
                {moreDropdown.items.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={href(item.href)}
                      onClick={() => closeAll()}
                      role="menuitem"
                      className="block py-2.5 px-1 text-[15px] font-semibold text-ink hover:text-red focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-dark rounded-sm"
                    >
                      {navLabel(dict, item.key)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
