import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import {
  personalIntegrationPrograms,
  economicDevelopmentPrograms,
  ProgramEntry,
} from '../../lib/programs';
import { useDict, useLocaleHref } from '../../lib/i18n';

function ProgramCard({ program }: { program: ProgramEntry }) {
  const dict = useDict();
  const href = useLocaleHref();
  const label = dict.common.programLabels[program.slug as keyof typeof dict.common.programLabels] || program.label;
  const summary =
    dict.programs.index.summaries[program.slug as keyof typeof dict.programs.index.summaries];
  const waitlist = program.availability === 'waitlist';
  return (
    <Link
      href={href(program.href)}
      className="group bg-white border border-line rounded-2xl px-7 py-8 flex flex-col gap-4 hover:border-red hover:shadow-md transition"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[22px] font-extrabold leading-tight text-navy">{label}</h3>
        {waitlist && (
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-full bg-accent-tint text-navy border border-accent/40">
            {dict.common.availability.waitlistShort}
          </span>
        )}
      </div>
      <p className="text-[15px] leading-relaxed text-slate flex-grow">{summary}</p>
      <span className="inline-flex items-center gap-2 text-[15px] font-extrabold text-navy">
        {dict.common.buttons.learnMore}
        <ArrowRight className="w-[18px] h-[18px] text-red transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  );
}

export default function ProgramsIndexPage() {
  const dict = useDict();
  const href = useLocaleHref();
  const t = dict.programs.index;

  return (
    <>
      <SeoHead pagePath="/programs" title={t.title} description={t.description} />

      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro} />

      <section className="bg-mist">
        <div className="container-page py-20 flex flex-col gap-10">
          <div className="max-w-[720px] flex flex-col gap-3">
            <div className="eyebrow text-red">{t.personalEyebrow}</div>
            <h2 className="text-[32px] font-extrabold tracking-tight text-navy">{t.personalTitle}</h2>
            <p className="text-lg leading-relaxed text-slate">{t.personalBody}</p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-6">
            {personalIntegrationPrograms.map((p) => (
              <ProgramCard key={p.slug} program={p} />
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="container-page py-20 flex flex-col gap-10">
          <div className="max-w-[720px] flex flex-col gap-3">
            <div className="eyebrow text-red">{t.economicEyebrow}</div>
            <h2 className="text-[32px] font-extrabold tracking-tight text-navy">{t.economicTitle}</h2>
            <p className="text-lg leading-relaxed text-slate">{t.economicBody}</p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-6">
            {economicDevelopmentPrograms.map((p) => (
              <ProgramCard key={p.slug} program={p} />
            ))}
          </div>
        </div>
      </section>

      <section className="bg-accent-tint">
        <div className="container-page py-16 flex flex-wrap items-center gap-x-16 gap-y-6">
          <div className="flex-[999_1_460px] min-w-0 flex flex-col gap-3">
            <h2 className="text-3xl font-extrabold tracking-tight text-navy">{t.notSureTitle}</h2>
            <p className="text-lg leading-relaxed text-slate">{t.notSureBody}</p>
          </div>
          <div className="flex-[1_1_240px] flex flex-col gap-3">
            <Link href={href('/apply')} className="btn-primary text-base py-4">
              {t.notSureCta}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
