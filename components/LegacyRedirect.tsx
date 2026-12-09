import React, { useEffect } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';

interface LegacyRedirectProps {
  to: string;
  label: string;
}

/**
 * Thin stub for old program slugs that have been renamed.
 * Fires meta-refresh (for crawlers) + client-side router.replace (for SPA
 * navigation). Visitor sees a short "Moved" message if JS is disabled.
 */
export default function LegacyRedirect({ to, label }: LegacyRedirectProps) {
  const router = useRouter();

  useEffect(() => {
    router.replace(to);
  }, [router, to]);

  return (
    <>
      <Head>
        <title>Redirecting… — Better Start USA Foundation, Inc.</title>
        <meta httpEquiv="refresh" content={`0; url=${to}`} />
        <link rel="canonical" href={to} />
        <meta name="robots" content="noindex" />
      </Head>
      <section className="bg-mist">
        <div className="container-page py-24 flex flex-col items-start gap-4">
          <h1 className="text-3xl font-extrabold tracking-tight text-navy">This program has a new home.</h1>
          <p className="text-lg text-slate">
            We&apos;ve reorganized our programs. You&apos;re being taken to <strong>{label}</strong>.
          </p>
          <Link href={to} className="btn-primary">
            Continue
          </Link>
        </div>
      </section>
    </>
  );
}
