import type { Locale } from './i18n/config';

/** Article slugs — stable across locales. Metadata is pulled from the active dictionary. */
export const ARTICLE_SLUGS = [
  'how-newcomer-orientation-works',
  'how-career-pathways-works',
  'how-hands-on-trade-training-works',
  'how-small-business-support-works',
] as const;

export type ArticleSlug = (typeof ARTICLE_SLUGS)[number];

export interface ArticleMeta {
  slug: ArticleSlug;
  title: string;
  description: string;
  date: string;
  program: string;
}

/**
 * Format a YYYY-MM-DD string using the locale's default date style.
 * Avoids timezone-day-shift by anchoring to UTC midnight.
 */
export function formatArticleDate(date: string, locale: Locale = 'en'): string {
  const [y, m, d] = date.split('-').map(Number);
  const localeTag = locale === 'ru' ? 'ru-RU' : locale === 'es' ? 'es-ES' : 'en-US';
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(localeTag, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
