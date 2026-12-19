import React from 'react';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import { getImpactSnapshot, describeManual, type ManualMetric } from '../../lib/impact';
import { useDict, useLocale } from '../../lib/i18n';

/**
 * Public impact page. Reads the baked manifest; shows whatever is
 * currently measured + attested. Hides metrics that are zero/null
 * rather than inventing figures (spec §3).
 */
export default function ImpactPage() {
  const dict = useDict();
  const locale = useLocale() as 'en' | 'ru' | 'es';
  const t = dict.pages.impact;
  const snapshot = getImpactSnapshot();
  const computed = snapshot.computed || {
    applicationsReceived: 0,
    uniqueFamiliesSupported: 0,
    referralsMade: 0,
    placementsConfirmed: 0,
    completedAssistance: 0,
    activeOpportunities: 0,
    activePartners: 0,
  };
  // Audit §3 + spec §3 "Keep internal operational statistics separate
  // from public impact reporting": applicationsReceived is an
  // operational count (not an outcome), so it is deliberately excluded
  // from the public /impact page. It stays visible in the admin
  // dashboard at /admin/impact for operator oversight.
  const PUBLIC_COMPUTED_KEYS: Array<keyof typeof computed> = [
    'uniqueFamiliesSupported',
    'referralsMade',
    'placementsConfirmed',
    'completedAssistance',
    'activeOpportunities',
    'activePartners',
  ];
  // Only show computed metrics with positive values — spec §3
  // "hide unavailable metrics rather than inventing figures".
  const computedEntries = PUBLIC_COMPUTED_KEYS
    .filter((k) => computed[k] > 0)
    .map((k) => ({ key: k, value: computed[k] }));

  const manual = snapshot.manual;
  const anyContent = computedEntries.length > 0 || manual.length > 0;

  return (
    <>
      <SeoHead pagePath="/impact" title={t.metaTitle} description={t.metaDescription} />
      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro} />

      <section>
        <div className="container-page py-12 md:py-16 max-w-[1040px] flex flex-col gap-10">
          {!anyContent && (
            <div className="bg-mist border border-line rounded-2xl p-8 flex flex-col gap-3">
              <h2 className="text-xl font-extrabold text-navy">{t.emptyHeading}</h2>
              <p className="text-base leading-relaxed text-slate">{t.emptyBody}</p>
            </div>
          )}

          {computedEntries.length > 0 && (
            <section className="flex flex-col gap-4">
              <h2 className="text-lg font-extrabold text-navy">{t.sectionComputedHeading}</h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {computedEntries.map((e) => (
                  <li key={e.key} className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-1">
                    <div className="text-[36px] md:text-[40px] font-extrabold text-red leading-none">{e.value.toLocaleString(locale)}</div>
                    <div className="text-[13px] uppercase tracking-wider font-bold text-slate/80">
                      {t.metricLabels[e.key as keyof typeof t.metricLabels] || e.key}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {manual.length > 0 && (
            <section className="flex flex-col gap-4">
              <h2 className="text-lg font-extrabold text-navy">{t.sectionAttestedHeading}</h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {manual.map((m) => (
                  <li key={m.slug}>
                    <ManualCard metric={m} locale={locale} sourceLabel={t.sourceLabel} periodLabel={t.reportingPeriodLabel} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {snapshot.computedAt && (
            <p className="text-[12px] text-slate/80">
              {t.lastUpdatedLabel}: {new Date(snapshot.computedAt).toLocaleString(locale)}
            </p>
          )}
        </div>
      </section>
    </>
  );
}

function ManualCard({ metric, locale, sourceLabel, periodLabel }: { metric: ManualMetric; locale: 'en' | 'ru' | 'es'; sourceLabel: string; periodLabel: string }) {
  const content = describeManual(metric, locale);
  const value = metric.value === null ? '—' : typeof metric.value === 'number' ? metric.value.toLocaleString(locale) : metric.value;
  const period = metric.reportingPeriodStart && metric.reportingPeriodEnd
    ? `${metric.reportingPeriodStart} – ${metric.reportingPeriodEnd}`
    : metric.reportingPeriodEnd || metric.reportingPeriodStart || '';
  return (
    <article className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-3">
      <div className="flex items-baseline gap-2">
        <div className="text-[32px] font-extrabold text-red leading-none">{value}</div>
        {metric.unit && <div className="text-[14px] text-slate">{metric.unit}</div>}
      </div>
      <div className="text-[15px] font-bold text-navy">{content.label || metric.slug}</div>
      {content.context && <p className="text-[13px] text-slate leading-relaxed">{content.context}</p>}
      <dl className="flex flex-col gap-1 text-[12px] text-slate/80 mt-1">
        {metric.source && (<div><dt className="inline font-bold uppercase tracking-wider">{sourceLabel}:</dt> <dd className="inline">{metric.source}</dd></div>)}
        {period && (<div><dt className="inline font-bold uppercase tracking-wider">{periodLabel}:</dt> <dd className="inline">{period}</dd></div>)}
      </dl>
    </article>
  );
}
