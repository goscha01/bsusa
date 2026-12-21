import React from 'react';
import Link from 'next/link';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import { useDict, useLocaleHref } from '../../lib/i18n';

export default function DonateCancelPage() {
  const dict = useDict();
  const href = useLocaleHref();
  const t = dict.pages.donate.cancel;

  return (
    <>
      <SeoHead pagePath="/donate/cancel" title={t.title} description={t.heroIntro} noindex />

      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro} />

      <section>
        <div className="container-page py-[72px] max-w-[760px] flex flex-col gap-4">
          <h2 className="text-2xl font-extrabold text-navy">{t.heading}</h2>
          <p className="text-[17px] leading-[1.7]">{t.body}</p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href={href('/donate')} className="btn-donation">{t.retry}</Link>
            <Link href={href('/contact')} className="btn-secondary">{t.contact}</Link>
          </div>
        </div>
      </section>
    </>
  );
}
