export const LOCALES = ['en', 'ru', 'es'] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';

export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
  ru: 'Русский',
  es: 'Español',
};

export const LOCALE_SHORT_NAMES: Record<Locale, string> = {
  en: 'EN',
  ru: 'RU',
  es: 'ES',
};

export const HTML_LANG: Record<Locale, string> = {
  en: 'en',
  ru: 'ru',
  es: 'es',
};

export const CANONICAL_ORIGIN = 'https://www.betterstartusa.org';

export function isLocale(value: string | undefined | null): value is Locale {
  return !!value && (LOCALES as readonly string[]).includes(value);
}

/** Strip a leading /ru or /es from a pathname, returning the English-equivalent path. */
export function stripLocaleFromPath(pathname: string): string {
  const match = pathname.match(/^\/(ru|es)(\/|$)/);
  if (!match) return pathname;
  const stripped = pathname.slice(match[1].length + 1); // drop "/ru" or "/es"
  return stripped === '' ? '/' : stripped;
}

/** Detect the active locale from a pathname (e.g. "/ru/about" → "ru"). */
export function detectLocaleFromPath(pathname: string): Locale {
  const match = pathname.match(/^\/(ru|es)(\/|$)/);
  if (match && isLocale(match[1])) return match[1];
  return DEFAULT_LOCALE;
}

/** Build a localized path. `locale='en'` returns the bare path; others get `/ru` or `/es` prefix. */
export function toLocalePath(pathname: string, locale: Locale): string {
  const base = stripLocaleFromPath(pathname);
  if (locale === DEFAULT_LOCALE) return base;
  if (base === '/') return `/${locale}`;
  return `/${locale}${base}`;
}
