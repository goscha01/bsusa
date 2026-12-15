import React, { useEffect } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useDict, useLocaleHref, interpolate } from '../lib/i18n';

interface LegacyRedirectProps {
  to: string;
  /** Slug of the destination program — used to resolve the localized label. */
  labelKey?: string;
  /** Fallback label used when labelKey isn't provided or doesn't match. */
  label?: string;
}

export default function LegacyRedirect({ to, labelKey, label }: LegacyRedirectProps) {
  const router = useRouter();
  const dict = useDict();
  const href = useLocaleHref();
  const target = href(to);
  const t = dict.common.redirect;
  const resolvedLabel =
    (labelKey && dict.common.programLabels[labelKey as keyof typeof dict.common.programLabels]) ||
    label ||
    '';

  useEffect(() => {
    router.replace(target);
  }, [router, target]);

  return (
    <>
      <Head>
        <title>{t.title}</title>
        <meta httpEquiv="refresh" content={`0; url=${target}`} />
        <link rel="canonical" href={target} />
        <meta name="robots" content="noindex" />
      </Head>
      <section className="bg-mist">
        <div className="container-page py-24 flex flex-col items-start gap-4">
          <h1 className="text-3xl font-extrabold tracking-tight text-navy">{t.heading}</h1>
          <p className="text-lg text-slate">
            {interpolate(t.body, { label: resolvedLabel })}
          </p>
          <Link href={target} className="btn-primary">
            {dict.common.buttons.continue}
          </Link>
        </div>
      </section>
    </>
  );
}
