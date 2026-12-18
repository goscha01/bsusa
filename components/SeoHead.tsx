import React from 'react';
import Head from 'next/head';
import {
  LOCALES,
  CANONICAL_ORIGIN,
  useLocale,
  toLocalePath,
  type Locale,
} from '../lib/i18n';

interface SeoHeadProps {
  /** Locale-neutral path (e.g. "/about"). The current locale prefix is applied for canonical, and all three locales appear in hreflang. */
  pagePath: string;
  title: string;
  description: string;
  /** Pass true to prevent indexing (e.g. form-success pages). */
  noindex?: boolean;
  /**
   * Open Graph image path, absolute or site-relative (e.g.
   * `/opportunities/adaptive-swimming-og.png`). When omitted, no `og:image`
   * tag is emitted and social scrapers fall back to a text-only card.
   */
  ogImage?: string;
  /** Image alt text for assistive technology + og:image:alt. */
  ogImageAlt?: string;
  /** Pixel width of the OG image. Recommended 1200. */
  ogImageWidth?: number;
  /** Pixel height of the OG image. Recommended 630. */
  ogImageHeight?: number;
  /**
   * og:type. Defaults to `website`. Opportunity and article detail pages
   * should set this to `article`.
   */
  ogType?: 'website' | 'article';
  /**
   * og:description / twitter:description override. Defaults to
   * `description`. Use this when the social-share description should differ
   * from the meta description (e.g. shorter, punchier).
   */
  ogDescription?: string;
  /** og:title / twitter:title override. Defaults to `title`. */
  ogTitle?: string;
}

const LOCALE_OG: Record<Locale, string> = {
  en: 'en_US',
  ru: 'ru_RU',
  es: 'es_ES',
};

const SITE_NAME = 'Better Start USA Foundation, Inc.';
const TWITTER_HANDLE = '@BetterStartUSA';

/**
 * Renders page-specific <title>, <meta description>, canonical link,
 * hreflang alternates for all locales + x-default, and Open Graph /
 * Twitter Card tags for social share previews.
 *
 * Keep this inside each page's shared implementation so the active locale
 * (resolved from the current URL via useLocale()) drives every tag.
 *
 * OG tags matter because scrapers for WhatsApp, Telegram, Facebook, iMessage
 * and most other link-preview surfaces do NOT run JavaScript — they read the
 * static HTML <head>, which is why opportunity content must be baked into
 * the static export at build time rather than loaded client-side.
 */
export default function SeoHead({
  pagePath,
  title,
  description,
  noindex,
  ogImage,
  ogImageAlt,
  ogImageWidth,
  ogImageHeight,
  ogType = 'website',
  ogDescription,
  ogTitle,
}: SeoHeadProps) {
  const locale = useLocale();

  // Normalize: strip trailing slash except for root, and ensure leading slash.
  const normalized = (() => {
    const raw = pagePath.startsWith('/') ? pagePath : `/${pagePath}`;
    if (raw === '/') return '/';
    return raw.endsWith('/') ? raw.slice(0, -1) : raw;
  })();

  const canonical = `${CANONICAL_ORIGIN}${withTrailingSlash(toLocalePath(normalized, locale))}`;

  const resolvedOgTitle = ogTitle || title;
  const resolvedOgDescription = ogDescription || description;
  const resolvedOgImage = ogImage ? toAbsoluteUrl(ogImage) : undefined;

  const enUrl = `${CANONICAL_ORIGIN}${withTrailingSlash(toLocalePath(normalized, 'en'))}`;
  const ruUrl = `${CANONICAL_ORIGIN}${withTrailingSlash(toLocalePath(normalized, 'ru'))}`;
  const esUrl = `${CANONICAL_ORIGIN}${withTrailingSlash(toLocalePath(normalized, 'es'))}`;

  return (
    <Head>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={canonical} />
      {/*
        hreflang alternates. Unrolled (vs. mapped over LOCALES) because the
        Next.js 14 pages-router `<Head>` dedup logic silently drops
        array-mapped `<link rel="alternate" hreflang=...>` siblings even
        with unique `key` props — only the first (or canonical-matching)
        one survives to the rendered HTML. Explicit, unkey'd siblings all
        pass through. Verified empirically against `out/about/index.html`.
      */}
      <link rel="alternate" hrefLang="en" href={enUrl} />
      <link rel="alternate" hrefLang="ru" href={ruUrl} />
      <link rel="alternate" hrefLang="es" href={esUrl} />
      <link rel="alternate" hrefLang="x-default" href={enUrl} />
      {noindex && <meta name="robots" content="noindex" />}

      {/* Open Graph */}
      <meta property="og:type" content={ogType} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:title" content={resolvedOgTitle} />
      <meta property="og:description" content={resolvedOgDescription} />
      <meta property="og:url" content={canonical} />
      <meta property="og:locale" content={LOCALE_OG[locale]} />
      {LOCALES.filter((l) => l !== locale).map((l) => (
        <meta key={l} property="og:locale:alternate" content={LOCALE_OG[l]} />
      ))}
      {resolvedOgImage && <meta property="og:image" content={resolvedOgImage} />}
      {resolvedOgImage && <meta property="og:image:secure_url" content={resolvedOgImage} />}
      {resolvedOgImage && ogImageAlt && (
        <meta property="og:image:alt" content={ogImageAlt} />
      )}
      {resolvedOgImage && ogImageWidth && (
        <meta property="og:image:width" content={String(ogImageWidth)} />
      )}
      {resolvedOgImage && ogImageHeight && (
        <meta property="og:image:height" content={String(ogImageHeight)} />
      )}

      {/* Twitter Card */}
      <meta
        name="twitter:card"
        content={resolvedOgImage ? 'summary_large_image' : 'summary'}
      />
      <meta name="twitter:site" content={TWITTER_HANDLE} />
      <meta name="twitter:title" content={resolvedOgTitle} />
      <meta name="twitter:description" content={resolvedOgDescription} />
      {resolvedOgImage && <meta name="twitter:image" content={resolvedOgImage} />}
      {resolvedOgImage && ogImageAlt && (
        <meta name="twitter:image:alt" content={ogImageAlt} />
      )}
    </Head>
  );
}

function withTrailingSlash(path: string): string {
  if (path === '') return '/';
  return path.endsWith('/') ? path : `${path}/`;
}

/**
 * Social-share meta values must be absolute URLs — relative paths are
 * rejected or inconsistently resolved by scrapers. Accept both forms on
 * input; emit absolute.
 */
function toAbsoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const withLeadingSlash = path.startsWith('/') ? path : `/${path}`;
  return `${CANONICAL_ORIGIN}${withLeadingSlash}`;
}
