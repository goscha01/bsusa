import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import SeoHead from './SeoHead';
import { ARTICLE_SLUGS, ArticleSlug, formatArticleDate } from '../lib/articles';
import { useDict, useLocale, useLocaleHref } from '../lib/i18n';
import { renderMarkup } from '../lib/i18n/markup';

interface ArticleLayoutProps {
  slug: ArticleSlug;
}

const programSlugLinks: Record<string, string> = {
  'Newcomer Orientation': '/programs/life-in-america',
  'Career Pathways': '/programs/career',
  'Hands-On Trade Training': '/programs/career',
  'Small Business Support': '/programs/start-business',
};

export default function ArticleLayout({ slug }: ArticleLayoutProps) {
  const dict = useDict();
  const locale = useLocale();
  const href = useLocaleHref();
  const common = dict.articles.common;
  const meta = dict.articles.meta[slug];
  const body = dict.articles.bodies[slug];
  const programNames = dict.articles.programNames;

  const moreSlugs = ARTICLE_SLUGS.filter((s) => s !== slug).slice(0, 3);

  const enProgram = (dict.articles as any).meta[slug].program;
  const programHref = programSlugLinks[enProgram] || '/programs';

  return (
    <>
      <SeoHead
        pagePath={`/articles/${slug}`}
        title={meta.metaTitle + common.siteSuffix}
        description={meta.description}
      />

      <section className="bg-mist border-b border-line">
        <div className="max-w-[800px] mx-auto px-6 pt-14 pb-16 flex flex-col gap-5">
          <Link href={href('/articles')} className="inline-flex items-center gap-2 text-[15px] font-bold text-navy hover:underline w-fit">
            <ArrowLeft className="w-[18px] h-[18px] text-red" aria-hidden="true" /> {common.allArticles}
          </Link>
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
            <Link
              href={href(programHref)}
              className="bg-accent-tint text-navy rounded-full px-3.5 py-1.5 text-[13px] font-extrabold hover:underline"
            >
              {meta.program}
            </Link>
            <time dateTime={meta.date} className="text-sm font-semibold text-muted">
              {formatArticleDate(meta.date, locale)}
            </time>
          </div>
          <h1 className="text-[34px] md:text-5xl font-extrabold tracking-[-0.025em] leading-[1.1] text-navy">{meta.title}</h1>
          <p className="text-lg md:text-xl leading-relaxed text-slate">{meta.description}</p>
        </div>
      </section>

      <article className="max-w-[800px] mx-auto px-6 pt-16 pb-[72px]">
        <div className="article-body">
          {body.map((block: any, i: number) => {
            if (block.type === 'p') return <p key={i}>{renderMarkup(block.text, i)}</p>;
            if (block.type === 'h2') return <h2 key={i}>{block.text}</h2>;
            if (block.type === 'h3') return <h3 key={i}>{block.text}</h3>;
            if (block.type === 'ul') {
              return (
                <ul key={i}>
                  {block.items.map((it: string, j: number) => (
                    <li key={j}>{renderMarkup(it, `${i}-${j}`)}</li>
                  ))}
                </ul>
              );
            }
            if (block.type === 'ol') {
              return (
                <ol key={i}>
                  {block.items.map((it: string, j: number) => (
                    <li key={j}>{renderMarkup(it, `${i}-${j}`)}</li>
                  ))}
                </ol>
              );
            }
            return null;
          })}
        </div>

        <div className="mt-12 bg-navy text-white rounded-[20px] p-9 flex flex-col gap-3.5">
          <h2 className="text-[28px] font-extrabold tracking-tight">{common.questionHeading}</h2>
          <p className="text-[17px] leading-relaxed text-onnavy">{common.questionBody}</p>
          <div className="flex flex-wrap gap-3 pt-1.5">
            <Link href={href('/contact')} className="btn-primary">{common.contactUs}</Link>
            <a href="mailto:help@betterstartusa.org" className="btn-outline-light">help@betterstartusa.org</a>
          </div>
        </div>
      </article>

      {moreSlugs.length > 0 && (
        <section className="bg-mist">
          <div className="container-page pt-[72px] pb-[88px] flex flex-col gap-7">
            <h2 className="text-[30px] font-extrabold tracking-tight text-navy">{common.moreArticlesHeading}</h2>
            <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-5">
              {moreSlugs.map((m) => {
                const mmeta = dict.articles.meta[m];
                return (
                  <li key={m}>
                    <Link href={href(`/articles/${m}`)} className="group h-full bg-white rounded-2xl p-7 flex flex-col gap-3 hover:shadow-md transition">
                      <span className="text-[13px] font-extrabold text-navy">{mmeta.program}</span>
                      <h3 className="text-xl font-extrabold leading-snug text-navy flex-grow">{mmeta.title}</h3>
                      <span className="inline-flex items-center gap-2 text-[15px] font-extrabold text-navy">
                        {common.readArticle}
                        <ArrowRight className="w-[18px] h-[18px] text-red transition-transform group-hover:translate-x-1" />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}
