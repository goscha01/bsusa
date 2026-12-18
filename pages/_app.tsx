import { useEffect } from 'react';
import type { AppProps } from 'next/app';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Layout from '../components/Layout';
import '../styles/globals.css';
import { classifyInboxFromEmail, trackEmailContact } from '../lib/analytics';
import { HTML_LANG, detectLocaleFromPath } from '../lib/i18n';
import { isSensitivePathname } from './_document';

/**
 * Global mailto click listener. Fires an `email_contact` GTM event any
 * time a user clicks a `mailto:` link anywhere on the site. Captures only
 * the routing category (donations / help / info / other) and the page
 * path — never the email address, donor name, or other PII.
 *
 * Opportunity pages are deliberately exempt (the detail-page "email us
 * about this opportunity" CTA does NOT fire this event) because the
 * `page` field would reveal that the user was on a sensitive-category
 * page. GA/Ads lose that signal intentionally. Donation + help +
 * general-inquiry mailto tracking elsewhere on the site is unaffected.
 */
function useMailtoTracking() {
  useEffect(() => {
    function onClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const anchor = target.closest?.('a[href^="mailto:"]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (isSensitivePathname(window.location.pathname)) return;
      const href = anchor.getAttribute('href') || '';
      const match = /^mailto:([^?&#]+)/i.exec(href);
      if (!match) return;
      trackEmailContact({
        inbox: classifyInboxFromEmail(match[1]),
        page: window.location.pathname,
      });
    }
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
}

/**
 * Keep <html lang="..."> in sync with the active locale. The _document.tsx
 * SSR default is "en" so the initial response is correct for English pages;
 * on client-side navigation we flip the attribute so assistive tech and
 * search tools see the right language without a hard reload.
 */
function useLocaleLang() {
  const router = useRouter();
  useEffect(() => {
    const locale = detectLocaleFromPath(router.pathname);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = HTML_LANG[locale];
    }
  }, [router.pathname]);
}

/**
 * When the user client-side-navigates FROM a sensitive page (opportunities)
 * TO a non-sensitive page (where GTM may be loaded on a hard reload later),
 * drop any analytics events that were queued into `window.dataLayer` while
 * on the sensitive page.
 *
 * Why this matters: `_document.tsx` does not load the GTM script on
 * sensitive routes, so any `dataLayer.push(...)` call on an opportunity
 * page is a no-op in isolation. But the array persists in memory across
 * SPA transitions (there's no hard page reload between Next Link clicks).
 * If a user visits an opportunity page, then Next-navigates to a
 * non-sensitive page that later hard-reloads with GTM active, the queue
 * from the opportunity visit could leak into GA4.
 *
 * Reset policy: preserve the bootstrap pushes (`gtm.start`, `gtm.js`,
 * consent updates) and drop anything else. Simpler + safer: on every
 * route transition OUT of a sensitive route, wipe to an empty array. GTM
 * re-initializes itself on the next page load if it ever runs.
 */
function useSensitiveRouteGuard() {
  const router = useRouter();
  useEffect(() => {
    let wasSensitive = isSensitivePathname(router.pathname);
    const onRouteChangeStart = (url: string) => {
      if (!wasSensitive) {
        wasSensitive = isSensitivePathname(normalizePathname(url));
        return;
      }
      // Leaving a sensitive route — clear stale queued events before GTM
      // could ever read them.
      if (typeof window !== 'undefined') {
        window.dataLayer = [];
      }
      wasSensitive = isSensitivePathname(normalizePathname(url));
    };
    router.events.on('routeChangeStart', onRouteChangeStart);
    return () => router.events.off('routeChangeStart', onRouteChangeStart);
  }, [router]);
}

function normalizePathname(urlOrPath: string): string {
  // Next.js router URL strings may contain query strings / hashes.
  const q = urlOrPath.indexOf('?');
  const h = urlOrPath.indexOf('#');
  let end = urlOrPath.length;
  if (q !== -1) end = Math.min(end, q);
  if (h !== -1) end = Math.min(end, h);
  return urlOrPath.slice(0, end);
}

export default function App({ Component, pageProps }: AppProps) {
  useMailtoTracking();
  useLocaleLang();
  useSensitiveRouteGuard();
  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=7" />
        <link rel="apple-touch-icon" href="/favicon.svg?v=7" />
        <meta name="theme-color" content="#0C2748" />
      </Head>

      <Layout>
        <Component {...pageProps} />
      </Layout>
    </>
  );
}
