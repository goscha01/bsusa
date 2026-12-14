import { useEffect } from 'react';
import type { AppProps } from 'next/app';
import Head from 'next/head';
import Layout from '../components/Layout';
import '../styles/globals.css';
import { classifyInboxFromEmail, trackEmailContact } from '../lib/analytics';

/**
 * Global mailto click listener. Fires an `email_contact` GTM event any
 * time a user clicks a `mailto:` link anywhere on the site. Captures only
 * the routing category (donations / help / info / other) and the page
 * path — never the email address, donor name, or other PII.
 *
 * Attached in capture phase so it runs even when a child handler calls
 * stopPropagation() on the click event.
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

export default function App({ Component, pageProps }: AppProps) {
  useMailtoTracking();
  return (
    <>
      <Head>
        <title>Better Start USA Foundation, Inc. — Adult education for immigrants and refugees</title>
        <meta name="description" content="Better Start USA Foundation, Inc. (BSUSA) provides adult education to immigrants and refugees in the U.S.: orientation to American life and work, career guidance, hands-on trade training, and small business support." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />

        {/* Favicon */}
        <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=7" />
        <link rel="apple-touch-icon" href="/favicon.svg?v=7" />

        {/* Theme color for mobile browsers */}
        <meta name="theme-color" content="#0C2748" />
      </Head>

      <Layout>
        <Component {...pageProps} />
      </Layout>
    </>
  );
}
