import { useEffect } from 'react';
import type { AppProps } from 'next/app';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Layout from '../components/Layout';
import '../styles/globals.css';
import { classifyInboxFromEmail, trackEmailContact } from '../lib/analytics';
import { HTML_LANG, detectLocaleFromPath } from '../lib/i18n';

/**
 * Global mailto click listener. Fires an `email_contact` GTM event any
 * time a user clicks a `mailto:` link anywhere on the site. Captures only
 * the routing category (donations / help / info / other) and the page
 * path — never the email address, donor name, or other PII.
 */
function useMailtoTracking() {
  useEffect(() => {
    function onClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const anchor = target.closest?.('a[href^="mailto:"]') as HTMLAnchorElement | null;
      if (!anchor) return;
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

export default function App({ Component, pageProps }: AppProps) {
  useMailtoTracking();
  useLocaleLang();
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
