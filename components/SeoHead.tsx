import React from 'react';
import Head from 'next/head';
import {
  LOCALES,
  CANONICAL_ORIGIN,
  useLocale,
  toLocalePath,
  DEFAULT_LOCALE,
} from '../lib/i18n';

interface SeoHeadProps {
  /** Locale-neutral path (e.g. "/about"). The current locale prefix is applied for canonical, and all three locales appear in hreflang. */
  pagePath: string;
  title: string;
  description: string;
  /** Pass true to prevent indexing (e.g. form-success pages). */
  noindex?: boolean;
}

/**
 * Renders page-specific <title>, <meta description>, canonical link and
 * hreflang alternates for all locales, plus x-default → English.
 *
 * Keep this inside each page's shared implementation so the active locale
 * (resolved from the current URL via useLocale()) drives every tag.
 */
export default function SeoHead({ pagePath, title, description, noindex }: SeoHeadProps) {
  const locale = useLocale();

  // Normalize: strip trailing slash except for root, and ensure leading slash.
  const normalized = (() => {
    const raw = pagePath.startsWith('/') ? pagePath : `/${pagePath}`;
    if (raw === '/') return '/';
    return raw.endsWith('/') ? raw.slice(0, -1) : raw;
  })();

  const canonical = `${CANONICAL_ORIGIN}${withTrailingSlash(toLocalePath(normalized, locale))}`;

  return (
    <Head>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={canonical} />
      {LOCALES.map((loc) => {
        const altPath = toLocalePath(normalized, loc);
        const altUrl = `${CANONICAL_ORIGIN}${withTrailingSlash(altPath)}`;
        return <link key={loc} rel="alternate" hrefLang={loc} href={altUrl} />;
      })}
      <link
        rel="alternate"
        hrefLang="x-default"
        href={`${CANONICAL_ORIGIN}${withTrailingSlash(toLocalePath(normalized, DEFAULT_LOCALE))}`}
      />
      {noindex && <meta name="robots" content="noindex" />}
    </Head>
  );
}

function withTrailingSlash(path: string): string {
  if (path === '') return '/';
  return path.endsWith('/') ? path : `${path}/`;
}
