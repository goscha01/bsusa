import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import { ARTICLE_SLUGS, formatArticleDate } from '../../lib/articles';
import { useDict, useLocale, useLocaleHref } from '../../lib/i18n';

export default function ArticlesIndexPage() {
  const dict = useDict();
  const locale = useLocale();
  const href = useLocaleHref();
  const t = dict.pages.articles;
  const common = dict.articles.common;

  const sorted = [...ARTICLE_SLUGS].sort((a, b) =>
    dict.articles.meta[b].date.localeCompare(dict.articles.meta[a].date)
  );

  return (
    <>
      <SeoHead pagePath="/articles" title={t.title} description={t.description} />

      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro} />

      <section>
        <ul className="container-page pt-[72px] pb-[104px] grid grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))] gap-6">
          {sorted.map((slug) => {
            const meta = dict.articles.meta[slug];
            return (
              <li key={slug}>
                <Link
                  href={href(`/articles/${slug}`)}
                  className="group h-full border border-line rounded-[20px] p-9 flex flex-col gap-4 hover:border-red hover:shadow-md transition"
                >
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
                    <span className="bg-accent-tint text-navy rounded-full px-3.5 py-1.5 text-[13px] font-extrabold">
                      {meta.program}
                    </span>
                    <time dateTime={meta.date} className="text-sm font-semibold text-muted">
                      {formatArticleDate(meta.date, locale)}
                    </time>
                  </div>
                  <h2 className="text-[26px] font-extrabold leading-tight tracking-[-0.01em] text-navy">{meta.title}</h2>
                  <p className="leading-[1.65] text-slate flex-grow">{meta.description}</p>
                  <span className="inline-flex items-center gap-2 text-[15px] font-extrabold text-navy">
                    {common.readArticle}
                    <ArrowRight className="w-[18px] h-[18px] text-red transition-transform group-hover:translate-x-1" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
