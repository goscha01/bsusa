import { useEffect } from 'react';
import type { AppProps } from 'next/app';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Layout from '../components/Layout';
import '../styles/globals.css';
import { classifyInboxFromEmail, trackEmailContact } from '../lib/analytics';
import { HTML_LANG, detectLocaleFromPath } from '../lib/i18n';
import { isSensitivePathname } from './_document';
import { AdminAuthProvider } from '../lib/admin/auth';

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
 * Force full-document navigation whenever the user crosses the
 * sensitive / non-sensitive route boundary. Addresses the 2026-12-17
 * amendment §3 ("clearing dataLayer does not necessarily stop an
 * already-loaded GTM or GA4 instance"):
 *
 *   - Non-sensitive → sensitive: a full reload nukes the live gtag.js
 *     instance. The destination (opportunity) page HTML doesn't load GTM
 *     (see _document.tsx), so gtag ceases to exist on the client. No
 *     `page_view` hits are sent for the opportunity URL.
 *
 *   - Sensitive → non-sensitive: a full reload re-initializes gtag from
 *     scratch. The destination's `document.referrer` is populated from
 *     the previous page's URL BUT the opportunity page set
 *     `<meta name="referrer" content="origin">`, so the browser passes
 *     only `https://www.betterstartusa.org/` as the referrer. gtag
 *     captures that origin-only value as `page_referrer`.
 *
 * Donation conversion tracking is preserved — all `/donate/*` ↔ other
 * non-sensitive navs remain SPA.
 *
 * Interception covers:
 *   1. Left-click on same-origin `<a>` without modifier keys (handles
 *      every Next `<Link>` since Link renders as `<a>`).
 *   2. Programmatic `router.push` / `router.replace` via a
 *      `routeChangeStart` listener that aborts the SPA nav and falls
 *      back to `window.location.assign`.
 *   3. `popstate` (back/forward). On a `popstate` that crosses the
 *      boundary, we reload the page to force a fresh gtag state.
 */
function useBoundaryNavGuard() {
  const router = useRouter();

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented) return;
      if (e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const anchor = target.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== '' && anchor.target !== '_self') return;
      const href = anchor.getAttribute('href') || '';
      if (!href || href.startsWith('#')) return;
      if (href.startsWith('mailto:') || href.startsWith('tel:')) return;
      let url;
      try {
        url = new URL(href, window.location.origin);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      const currentSensitive = isSensitivePathname(window.location.pathname);
      const nextSensitive = isSensitivePathname(url.pathname);
      if (currentSensitive !== nextSensitive) {
        e.preventDefault();
        e.stopPropagation();
        window.location.assign(url.href);
      }
    }
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  useEffect(() => {
    const onRouteChangeStart = (url: string) => {
      if (typeof window === 'undefined') return;
      const currentSensitive = isSensitivePathname(window.location.pathname);
      const nextSensitive = isSensitivePathname(normalizePathname(url));
      if (currentSensitive === nextSensitive) return;
      // Next.js accepts a thrown string as the signal to abort the
      // in-flight route change. We trigger a full reload immediately
      // after, so the thrown error is never visible to the user.
      window.location.assign(url);
      // eslint-disable-next-line no-throw-literal
      throw 'Route change aborted — boundary crossing handled by useBoundaryNavGuard';
    };
    router.events.on('routeChangeStart', onRouteChangeStart);
    return () => router.events.off('routeChangeStart', onRouteChangeStart);
  }, [router]);

  useEffect(() => {
    // Back/forward crossing the boundary: by the time popstate fires
    // Next.js has already updated location.pathname and will begin the
    // SPA transition. Force a reload so gtag is re-initialized in the
    // destination's privacy posture.
    function onPopState() {
      const prev = lastPathRef.previous;
      const now = window.location.pathname;
      if (prev === null) {
        lastPathRef.previous = now;
        return;
      }
      if (isSensitivePathname(prev) !== isSensitivePathname(now)) {
        window.location.reload();
      }
      lastPathRef.previous = now;
    }
    const lastPathRef: { previous: string | null } = {
      previous: typeof window !== 'undefined' ? window.location.pathname : null,
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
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
  useBoundaryNavGuard();
  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=7" />
        <link rel="apple-touch-icon" href="/favicon.svg?v=7" />
        <meta name="theme-color" content="#0C2748" />
      </Head>

      <AdminAuthProvider>
        <Layout>
          <Component {...pageProps} />
        </Layout>
      </AdminAuthProvider>
    </>
  );
}
