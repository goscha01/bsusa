import React from 'react';
import Link from 'next/link';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import StoryCard from '../StoryCard';
import { listStories } from '../../lib/stories';
import { useDict, useLocale, useLocaleHref, interpolate } from '../../lib/i18n';

/**
 * Public stories listing. Reads the static manifest — spec §7 forbids
 * fabricated or placeholder entries, so when the manifest is empty we
 * render an honest "stories are coming" message with an email CTA.
 */
export default function StoriesIndexPage() {
  const dict = useDict();
  const locale = useLocale() as 'en' | 'ru' | 'es';
  const href = useLocaleHref();
  const t = dict.pages.stories.index;

  const stories = listStories();

  return (
    <>
      <SeoHead pagePath="/stories" title={t.metaTitle} description={t.metaDescription} />
      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro} />

      <section>
        <div className="container-page py-12 md:py-16 max-w-[1040px] flex flex-col gap-8">
          {stories.length === 0 ? (
            <div className="bg-mist border border-line rounded-2xl p-8 flex flex-col gap-3">
              <h2 className="text-xl font-extrabold text-navy">{t.emptyHeading}</h2>
              <p className="text-base leading-relaxed text-slate">
                {interpolate(t.emptyBody, { email: t.contactEmail })}{' '}
                <a href="mailto:info@betterstartusa.org" className="font-bold text-navy underline decoration-red underline-offset-4">
                  info@betterstartusa.org
                </a>
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {stories.map((s) => (
                <li key={s.id}>
                  <StoryCard story={s} locale={locale} anonymousLabel={t.anonymousLabel} />
                </li>
              ))}
            </ul>
          )}
          <div>
            <Link href={href('/')} className="text-[13px] text-slate underline">← {t.backToHome}</Link>
          </div>
        </div>
      </section>
    </>
  );
}
