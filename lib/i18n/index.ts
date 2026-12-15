import { useRouter } from 'next/router';
import { useMemo } from 'react';
import {
  type Locale,
  DEFAULT_LOCALE,
  detectLocaleFromPath,
  toLocalePath,
  stripLocaleFromPath,
  LOCALES,
  LOCALE_NAMES,
  LOCALE_SHORT_NAMES,
  HTML_LANG,
  CANONICAL_ORIGIN,
} from './config';
import { dictionaries, type Dictionary } from './dictionaries';

export {
  LOCALES,
  DEFAULT_LOCALE,
  LOCALE_NAMES,
  LOCALE_SHORT_NAMES,
  HTML_LANG,
  CANONICAL_ORIGIN,
  toLocalePath,
  stripLocaleFromPath,
  detectLocaleFromPath,
};
export type { Locale };

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}

/** Hook: current locale derived from pathname; synchronous and SSR-safe. */
export function useLocale(): Locale {
  const router = useRouter();
  // `router.pathname` is the compile-time path pattern ("/ru/about"), not the
  // live URL. For static export it's reliable because all routes are known.
  return detectLocaleFromPath(router.pathname);
}

/** Hook: active dictionary. Memoized; cheap enough to re-run per render. */
export function useDict(): Dictionary {
  const locale = useLocale();
  return useMemo(() => getDictionary(locale), [locale]);
}

/** Hook: builder for href values that stay on the current locale. */
export function useLocaleHref(): (href: string) => string {
  const locale = useLocale();
  return useMemo(() => (href: string) => toLocalePath(href, locale), [locale]);
}

/**
 * Interpolate `{name}` placeholders in a translated string.
 * Values are coerced to string. Missing placeholders are left as-is so a
 * visible defect surfaces instead of silently swallowed keys.
 */
export function interpolate(
  template: string,
  values: Record<string, string | number> = {},
): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    key in values ? String(values[key]) : `{${key}}`,
  );
}
