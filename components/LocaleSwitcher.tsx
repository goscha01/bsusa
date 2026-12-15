import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Globe, Check, ChevronDown } from 'lucide-react';
import { LOCALES, LOCALE_NAMES, useLocale, toLocalePath, type Locale } from '../lib/i18n';

const LANG_STORAGE_KEY = 'bsusa_pref_lang';

/**
 * Persist the user's choice so `_app` can nudge them back if they land on a
 * mismatched URL. We never auto-redirect — explicit URLs win — but a
 * language switcher that forgets your pick between pages is a worse product.
 */
export function rememberLocale(locale: Locale) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, locale);
  } catch {
    /* private browsing */
  }
}

export function getRememberedLocale(): Locale | null {
  if (typeof window === 'undefined') return null;
  try {
    const v = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (v === 'en' || v === 'ru' || v === 'es') return v;
    return null;
  } catch {
    return null;
  }
}

interface LocaleSwitcherProps {
  /** 'compact' is for the desktop header; 'stacked' is for mobile drawer. */
  variant?: 'compact' | 'stacked';
  onNavigate?: () => void;
}

export default function LocaleSwitcher({ variant = 'compact', onNavigate }: LocaleSwitcherProps) {
  const router = useRouter();
  const currentLocale = useLocale();
  const [open, setOpen] = useState(false);

  function onPick(locale: Locale) {
    rememberLocale(locale);
    setOpen(false);
    onNavigate?.();
  }

  if (variant === 'stacked') {
    return (
      <div className="pt-3 mt-2 border-t border-line flex flex-col gap-1">
        <div className="pb-1 eyebrow text-muted">Language / Язык / Idioma</div>
        {LOCALES.map((loc) => {
          const href = toLocalePath(router.asPath.split('?')[0], loc) || '/';
          const active = currentLocale === loc;
          return (
            <Link
              key={loc}
              href={href}
              onClick={() => onPick(loc)}
              aria-current={active ? 'true' : undefined}
              className={`py-2.5 pl-4 text-base font-semibold flex items-center justify-between ${
                active ? 'text-red' : 'text-ink hover:text-navy'
              }`}
            >
              <span>{LOCALE_NAMES[loc]}</span>
              {active && <Check className="w-4 h-4" aria-hidden="true" />}
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-navy py-3 border-b-2 border-transparent hover:text-navy-light"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Globe className="w-4 h-4" aria-hidden="true" />
        {currentLocale.toUpperCase()}
        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute right-0 top-full w-[180px] bg-white border border-line rounded-xl shadow-lg py-2 z-30 flex flex-col">
          {LOCALES.map((loc) => {
            const href = toLocalePath(router.asPath.split('?')[0], loc) || '/';
            const active = currentLocale === loc;
            return (
              <Link
                key={loc}
                href={href}
                onClick={() => onPick(loc)}
                aria-current={active ? 'true' : undefined}
                className={`px-4 py-2 text-[14px] font-semibold flex items-center justify-between ${
                  active ? 'text-red' : 'text-ink hover:text-navy hover:bg-mist'
                }`}
              >
                <span>{LOCALE_NAMES[loc]}</span>
                {active && <Check className="w-4 h-4" aria-hidden="true" />}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
