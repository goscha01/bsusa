import React from 'react';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import { useDict, useLocale } from '../../lib/i18n';

export default function PrivacyPage() {
  const dict = useDict();
  const locale = useLocale();
  const t = dict.pages.privacy;

  return (
    <>
      <SeoHead pagePath="/privacy" title={t.title} description={t.description} />

      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro} />

      <section>
        <div className="container-page py-[72px] max-w-[820px] article-body">
          {locale !== 'en' && t.translationNote && (
            <p className="rounded-xl border border-accent/40 bg-accent-tint/60 px-5 py-4 text-sm leading-relaxed text-navy not-article">
              {t.translationNote}
            </p>
          )}
          <p className="text-[13px] font-semibold text-muted">{t.effective}</p>
          {t.sections.map((s: { heading: string; body: string }, i: number) => (
            <React.Fragment key={i}>
              <h2>{s.heading}</h2>
              <p>{s.body}</p>
            </React.Fragment>
          ))}
        </div>
      </section>
    </>
  );
}
