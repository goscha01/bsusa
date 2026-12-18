import React from 'react';
import Link from 'next/link';
import { MapPin, Users, Calendar, Languages } from 'lucide-react';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import {
  listIndexedOpportunities,
  type OpportunityEntry,
} from '../../lib/opportunities';
import { useDict, useLocale, useLocaleHref, interpolate } from '../../lib/i18n';

/**
 * Public catalog of active community opportunities.
 *
 * Phase 1 (PR-A): the catalog reads directly from `lib/opportunities.ts`
 * and only the SwimRight entry is present. The §4.1 "filter UI" is
 * intentionally omitted while the catalog has a single entry — the spec
 * forbids showing filters when there are only one or two opportunities
 * ("Do not display unnecessary filters for a directory containing only
 * one or two opportunities.") Filters are reintroduced once Phase 2
 * partners contribute additional opportunities.
 */
export default function OpportunitiesIndexPage() {
  const dict = useDict();
  const locale = useLocale();
  const href = useLocaleHref();
  const t = dict.opportunities.index;
  const items = dict.opportunities.items as Record<string, OpportunityI18n>;

  const opportunities = listIndexedOpportunities();

  return (
    <>
      <SeoHead
        pagePath="/opportunities"
        title={t.metaTitle}
        description={t.metaDescription}
        ogType="website"
      />

      <PageHero
        eyebrow={t.heroEyebrow}
        title={t.heroTitle}
        intro={t.heroIntro}
      />

      <section>
        <div className="container-page py-12 md:py-16 max-w-[1040px] flex flex-col gap-8">
          {opportunities.length === 0 ? (
            <div className="bg-mist border border-line rounded-2xl p-8 flex flex-col gap-3">
              <h2 className="text-xl font-extrabold text-navy">
                {t.emptyStateTitle}
              </h2>
              <p className="text-base leading-relaxed text-slate">
                {interpolate(t.emptyStateBody, { email: 'info@betterstartusa.org' })}
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {opportunities.map((opp) => (
                <li key={opp.slug}>
                  <OpportunityCard
                    opportunity={opp}
                    itemContent={items[opp.slug]}
                    detailHref={href(`/opportunities/${opp.slug}`)}
                    labels={t}
                    locale={locale}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}

interface OpportunityI18n {
  title: string;
  providerDisplayName: string;
  summary: string;
  metaTitle?: string;
  metaDescription?: string;
}

interface IndexLabels {
  providerLabel: string;
  locationLabel: string;
  capacityLabel: string;
  windowLabel: string;
  languageLabel: string;
  capacityEstimated: string;
  capacitySingle: string;
  capacityUnlimited: string;
  capacityUnknown: string;
  windowThrough: string;
  windowFromTo: string;
  windowOngoing: string;
  learnMore: string;
  statusLabels: Record<string, string>;
}

function OpportunityCard({
  opportunity,
  itemContent,
  detailHref,
  labels,
  locale,
}: {
  opportunity: OpportunityEntry;
  itemContent: OpportunityI18n | undefined;
  detailHref: string;
  labels: IndexLabels;
  locale: string;
}) {
  const title = itemContent?.title || opportunity.slug;
  const summary = itemContent?.summary || '';
  const provider = itemContent?.providerDisplayName || opportunity.providerId;

  return (
    <article className="h-full bg-white border border-line rounded-2xl p-6 md:p-7 flex flex-col gap-4 hover:border-navy transition-colors">
      <div className="flex items-start justify-between gap-4">
        <StatusBadge status={opportunity.status} labels={labels.statusLabels} />
      </div>
      <h2 className="text-[22px] md:text-[26px] font-extrabold tracking-tight text-navy leading-[1.2]">
        <Link href={detailHref} className="hover:text-red">
          {title}
        </Link>
      </h2>
      <p className="text-[15px] leading-relaxed text-slate">{summary}</p>

      <dl className="flex flex-col gap-2.5 text-[14px] text-ink mt-1">
        <MetaRow
          icon={<Users className="w-[16px] h-[16px] text-red shrink-0" aria-hidden="true" />}
          term={labels.providerLabel}
          value={provider}
        />
        <MetaRow
          icon={<MapPin className="w-[16px] h-[16px] text-red shrink-0" aria-hidden="true" />}
          term={labels.locationLabel}
          value={opportunity.serviceLocation}
        />
        <MetaRow
          icon={<Calendar className="w-[16px] h-[16px] text-red shrink-0" aria-hidden="true" />}
          term={labels.windowLabel}
          value={formatWindow(opportunity, labels, locale)}
        />
        <MetaRow
          icon={<Languages className="w-[16px] h-[16px] text-red shrink-0" aria-hidden="true" />}
          term={labels.languageLabel}
          value={formatLanguages(opportunity.languagesAvailable, locale)}
        />
      </dl>

      <div className="mt-auto pt-2">
        <Link href={detailHref} className="btn-outline">
          {labels.learnMore}
        </Link>
      </div>
    </article>
  );
}

function MetaRow({
  icon,
  term,
  value,
}: {
  icon: React.ReactNode;
  term: string;
  value: string;
}) {
  return (
    <div className="flex gap-2 items-start">
      <span className="mt-[2px]">{icon}</span>
      <div className="flex flex-col">
        <dt className="text-[11px] uppercase tracking-wider font-bold text-slate/80">{term}</dt>
        <dd className="text-[14px] leading-snug text-ink">{value}</dd>
      </div>
    </div>
  );
}

function StatusBadge({
  status,
  labels,
}: {
  status: string;
  labels: Record<string, string>;
}) {
  const label = labels[status] || status;
  // Status-driven color variants — kept low-contrast so the card title
  // stays dominant. Draft/Archived don't appear in public listings.
  const toneClass =
    status === 'open'
      ? 'bg-[#E6F4EA] text-[#1F6F3F] border-[#1F6F3F]/20'
      : status === 'limited'
        ? 'bg-accent-tint text-navy border-accent/40'
        : status === 'waitlist'
          ? 'bg-accent-tint text-navy border-accent/40'
          : status === 'closed' || status === 'expired'
            ? 'bg-mist text-slate border-line'
            : /* coming_soon */ 'bg-mist text-navy border-line';
  return (
    <span
      className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${toneClass}`}
    >
      {label}
    </span>
  );
}

function formatWindow(
  opp: OpportunityEntry,
  labels: IndexLabels,
  locale: string,
): string {
  const fmt = (iso: string) => formatMonthYear(iso, locale);
  if (!opp.serviceStart && !opp.serviceEnd) return labels.windowOngoing;
  if (opp.serviceStart && opp.serviceEnd) {
    return interpolate(labels.windowFromTo, {
      start: fmt(opp.serviceStart),
      end: fmt(opp.serviceEnd),
    });
  }
  if (opp.serviceEnd) {
    return interpolate(labels.windowThrough, { date: fmt(opp.serviceEnd) });
  }
  return labels.windowOngoing;
}

function formatMonthYear(iso: string, locale: string): string {
  try {
    const d = new Date(iso + 'T00:00:00Z');
    return new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(d);
  } catch {
    return iso;
  }
}

function formatLanguages(codes: string[], locale: string): string {
  if (!codes.length) return '—';
  try {
    const dn = new Intl.DisplayNames([locale], { type: 'language' });
    return codes
      .map((c) => {
        const name = dn.of(c);
        return name ? name : c.toUpperCase();
      })
      .join(', ');
  } catch {
    return codes.map((c) => c.toUpperCase()).join(', ');
  }
}
