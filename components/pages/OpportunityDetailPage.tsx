import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ExternalLink,
  MapPin,
  Users,
  Calendar,
  Languages,
  Info,
  Mail,
  CircleDollarSign,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import OpportunityApplicationForm from '../OpportunityApplicationForm';
import StoryCard from '../StoryCard';
import { listStoriesForOpportunity } from '../../lib/stories';
import {
  getOpportunityBySlug,
  resolveOpportunityI18n,
  type OpportunityEntry,
  type OpportunityItemI18n,
  type OpportunityStatus,
} from '../../lib/opportunities';
import {
  fetchOpportunityState,
  type OpportunityLiveState,
  type OpportunityFormSchema,
} from '../../lib/opportunities-client';
import { useDict, useLocale, useLocaleHref, interpolate } from '../../lib/i18n';
import { trackOpportunityViewed } from '../../lib/analytics';

/**
 * Single opportunity detail page.
 *
 * - Content (title, summary, eligibility, etc.) is BAKED at build time
 *   from the locale JSON + lib/opportunities.ts so it renders instantly
 *   on first paint and reaches social scrapers without JS.
 * - State (status, confirmed placements, remaining availability,
 *   applicationDeadline) is HYDRATED from the public API on mount so
 *   stale baked status never gates a real user. The static fallback is
 *   the build-time status while the fetch is in-flight.
 * - If live hydration fails, the application form shows an
 *   "Applications temporarily unavailable" panel and submit stays
 *   disabled (amendment §10 "if live availability cannot be verified,
 *   disable application submission until the backend becomes available").
 * - Server-side validation in opp-public.mjs is the authoritative gate
 *   — the client UI is user-facing not security-critical.
 */
export default function OpportunityDetailPage({ slug }: { slug: string }) {
  const dict = useDict();
  const locale = useLocale();
  const href = useLocaleHref();

  const opportunity = getOpportunityBySlug(slug);
  const t = dict.opportunities.detail;
  const items = dict.opportunities.items as Record<string, OpportunityItemI18n>;
  const content = resolveOpportunityI18n(slug, locale, items);

  const [live, setLive] = useState<OpportunityLiveState | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveLoading, setLiveLoading] = useState<boolean>(true);
  const [form, setForm] = useState<OpportunityFormSchema | null>(null);

  // Fire the generic (no-slug) analytics event once per mount, after the
  // initial render. Scrubbed per amendment §10.
  useEffect(() => {
    trackOpportunityViewed();
  }, []);

  // Hydrate live state. On failure we leave `live=null` and surface an
  // error state in the form section — the detail page body itself still
  // renders based on baked content.
  useEffect(() => {
    let cancelled = false;
    async function run() {
      const res = await fetchOpportunityState(slug);
      if (cancelled) return;
      if (res.ok && res.opportunity) {
        setLive(res.opportunity);
        setLiveError(null);
        setForm(res.form || { fields: [] });
      } else {
        setLive(null);
        setLiveError(res.error || 'unknown');
        setForm(null);
      }
      setLiveLoading(false);
    }
    run();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  // The build filter in `listBakedOpportunitySlugs()` already prevents
  // draft/archived slugs from entering the static export — if we somehow
  // land here with an unknown slug, bail out gracefully. This path is
  // essentially unreachable in production but is cheap insurance.
  if (!opportunity || !content) {
    return (
      <>
        <SeoHead
          pagePath="/opportunities"
          title={dict.opportunities.index.metaTitle}
          description={dict.opportunities.index.metaDescription}
          noindex
        />
        <PageHero
          eyebrow={t.breadcrumb}
          title={dict.opportunities.index.emptyStateTitle}
        />
      </>
    );
  }

  const pagePath = `/opportunities/${slug}`;
  const windowText = formatWindow(opportunity, locale);
  const capacityText = formatCapacity(opportunity, locale);

  return (
    <>
      <SeoHead
        pagePath={pagePath}
        title={content.metaTitle || content.title}
        description={content.metaDescription || content.summary}
        ogType="article"
        ogDescription={content.ogDescription || content.summary}
        ogImage={opportunity.featuredImage}
        ogImageAlt={content.title}
      />

      <PageHero
        eyebrow={t.breadcrumb}
        title={content.title}
        intro={content.summary}
        aside={
          <div className="flex flex-col gap-3 items-end">
            <StatusBadge status={opportunity.status} labels={t.statusLabels} />
          </div>
        }
      />

      <section>
        <div className="container-page py-12 md:py-16 max-w-[920px] flex flex-col gap-7">
          {/* Back link */}
          <div>
            <Link
              href={href('/opportunities')}
              className="inline-flex items-center gap-2 text-sm font-bold text-navy hover:text-red"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              {t.backToOpportunities}
            </Link>
          </div>

          {/* Facilitation disclosure — makes it explicit that BSUSA refers, provider delivers */}
          <div className="bg-mist border border-line rounded-2xl p-6 md:p-7 flex gap-4 items-start">
            <Info className="w-6 h-6 text-navy shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-2">
              <h2 className="text-lg font-extrabold text-navy">
                {t.facilitationHeading}
              </h2>
              <p className="text-[15px] leading-relaxed text-slate">
                {interpolate(t.facilitationBody, {
                  provider: content.providerDisplayName,
                })}
              </p>
            </div>
          </div>

          {/* Fact panel */}
          <dl className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FactRow
              icon={<Users className="w-[18px] h-[18px] text-red shrink-0" aria-hidden="true" />}
              term={t.providerHeading}
              value={
                <span className="flex flex-col gap-1">
                  <span className="font-bold text-navy">
                    {content.providerDisplayName}
                  </span>
                  <a
                    href={opportunity.providerWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[13px] text-navy hover:text-red underline decoration-red underline-offset-4"
                  >
                    {t.providerWebsiteLabel}
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </span>
              }
            />
            <FactRow
              icon={<MapPin className="w-[18px] h-[18px] text-red shrink-0" aria-hidden="true" />}
              term={t.locationHeading}
              value={<span>{opportunity.serviceLocation}</span>}
            />
            <FactRow
              icon={<Calendar className="w-[18px] h-[18px] text-red shrink-0" aria-hidden="true" />}
              term={t.windowHeading}
              value={
                <span className="flex flex-col gap-1">
                  <span>{windowText}</span>
                  {content.windowNote && (
                    <span className="text-[13px] text-slate">
                      {content.windowNote}
                    </span>
                  )}
                </span>
              }
            />
            <FactRow
              icon={<Users className="w-[18px] h-[18px] text-red shrink-0" aria-hidden="true" />}
              term={t.capacityHeading}
              value={
                <span className="flex flex-col gap-1">
                  <span>{capacityText}</span>
                  {content.capacityNote && (
                    <span className="text-[13px] text-slate">
                      {content.capacityNote}
                    </span>
                  )}
                </span>
              }
            />
            <FactRow
              icon={<Languages className="w-[18px] h-[18px] text-red shrink-0" aria-hidden="true" />}
              term={t.languageSupportHeading}
              value={
                <span className="flex flex-col gap-1">
                  <span>{formatLanguages(opportunity.languagesAvailable, locale)}</span>
                  {content.languageSupportNote && (
                    <span className="text-[13px] text-slate">
                      {content.languageSupportNote}
                    </span>
                  )}
                </span>
              }
            />
            <FactRow
              icon={<CircleDollarSign className="w-[18px] h-[18px] text-red shrink-0" aria-hidden="true" />}
              term={t.costHeading}
              value={<span>{content.costNote}</span>}
            />
          </dl>

          {/* Funding attribution */}
          {content.funderDisplayName && (
            <div className="bg-white border border-line rounded-2xl p-6 md:p-7 flex flex-col gap-3">
              <h2 className="text-lg font-extrabold text-navy">
                {t.fundingHeading}
              </h2>
              <p className="text-[15px] leading-relaxed text-slate">
                {interpolate(t.fundingBody, {
                  funder: content.funderDisplayName,
                })}
              </p>
            </div>
          )}

          {/* Detailed description */}
          <div className="bg-white border border-line rounded-2xl p-6 md:p-7 flex flex-col gap-3">
            <h2 className="text-lg font-extrabold text-navy">
              {t.whatToExpectHeading}
            </h2>
            <p className="text-[15px] leading-relaxed">
              {content.detailedDescription}
            </p>
            {content.whatToExpect && (
              <p className="text-[15px] leading-relaxed">
                {content.whatToExpect}
              </p>
            )}
          </div>

          {/* Eligibility */}
          <div className="bg-white border border-line rounded-2xl p-6 md:p-7 flex flex-col gap-3">
            <h2 className="text-lg font-extrabold text-navy">
              {t.eligibilityHeading}
            </h2>
            <p className="text-[15px] leading-relaxed">{content.eligibility}</p>
          </div>

          {/*
            Application UX. Resolution priority:
              1. While live state is loading → neutral spinner panel.
              2. If live state fetch failed → form component renders its
                 own "temporarily unavailable" state (submit disabled).
              3. If live status ∈ {open, limited, waitlist} AND capacity
                 remaining → render the application form.
              4. If live status ∈ {closed, expired} → closed panel.
              5. If live status === coming_soon → coming-soon panel with
                 a plain mailto link (no form).
          */}
          {liveLoading ? (
            <div className="bg-mist border border-line rounded-2xl p-6 md:p-7 flex gap-4 items-center">
              <Loader2 className="w-6 h-6 text-navy animate-spin shrink-0" aria-hidden="true" />
              <span className="text-[15px] text-slate">
                {t.capacityHeading}…
              </span>
            </div>
          ) : (() => {
            const liveStatus = live?.status;
            if (liveStatus === 'closed' || liveStatus === 'expired') {
              return <ClosedPanel status={liveStatus} labels={t.statusLabels} />;
            }
            if (liveStatus === 'coming_soon' || (!live && opportunity.status === 'coming_soon')) {
              return (
                <ComingSoonPanel
                  title={content.title}
                  headingLabel={t.comingSoonHeading}
                  body={t.comingSoonBody}
                  ctaLabel={t.comingSoonCtaLabel}
                  ctaSubject={t.comingSoonCtaSubject}
                />
              );
            }
            // open / limited / waitlist OR live fetch failed — the form
            // component renders its own blocked/unavailable states.
            return (
              <OpportunityApplicationForm
                slug={slug}
                live={live}
                liveError={liveError}
                providerDisplayName={content.providerDisplayName}
                form={form}
              />
            );
          })()}

          {/* Disclaimer */}
          <div className="bg-mist border border-line rounded-2xl p-6 md:p-7 flex gap-4 items-start">
            <ShieldAlert className="w-6 h-6 text-navy shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-2">
              <h2 className="text-lg font-extrabold text-navy">
                {t.disclaimerHeading}
              </h2>
              <p className="text-[14px] leading-relaxed text-slate">
                {t.disclaimerBody}
              </p>
            </div>
          </div>

          {/* Opportunity-scoped stories. Spec §7: show real stories on
              the detail page; show NOTHING when there are none (no
              placeholder carousel). */}
          {(() => {
            const stories = listStoriesForOpportunity(slug);
            if (stories.length === 0) return null;
            return (
              <div className="bg-white border border-line rounded-2xl p-6 md:p-7 flex flex-col gap-5">
                <h2 className="text-lg font-extrabold text-navy">{dict.pages.stories.index.heroTitle}</h2>
                <ul className="flex flex-col gap-4">
                  {stories.slice(0, 3).map((s) => (
                    <li key={s.id}>
                      <StoryCard story={s} locale={locale as 'en' | 'ru' | 'es'} anonymousLabel={dict.pages.stories.index.anonymousLabel} />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })()}

          {/* Back link (bottom) */}
          <div>
            <Link
              href={href('/opportunities')}
              className="inline-flex items-center gap-2 text-sm font-bold text-navy hover:text-red"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              {t.backToOpportunities}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

function FactRow({
  icon,
  term,
  value,
}: {
  icon: React.ReactNode;
  term: string;
  value: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-line rounded-2xl p-5 flex gap-3 items-start">
      <span className="mt-[2px]">{icon}</span>
      <div className="flex flex-col gap-1 min-w-0">
        <dt className="text-[11px] uppercase tracking-wider font-bold text-slate/80">
          {term}
        </dt>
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
  const toneClass =
    status === 'open'
      ? 'bg-[#E6F4EA] text-[#1F6F3F] border-[#1F6F3F]/20'
      : status === 'limited' || status === 'waitlist'
        ? 'bg-accent-tint text-navy border-accent/40'
        : status === 'closed' || status === 'expired'
          ? 'bg-white/90 text-slate border-line'
          : /* coming_soon */ 'bg-white text-navy border-line';
  return (
    <span
      className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${toneClass}`}
    >
      {label}
    </span>
  );
}

/**
 * Shown while status is `coming_soon`. Deliberately NOT a form — per the
 * 2026-12-17 amendments, PR-A must not ship a temporary mailto form or
 * simulated-success panel. This is just a plain contact hyperlink that
 * opens the user's email client, with no submission UI, no honeypot, no
 * input fields.
 */
function ComingSoonPanel({
  title,
  headingLabel,
  body,
  ctaLabel,
  ctaSubject,
}: {
  title: string;
  headingLabel: string;
  body: string;
  ctaLabel: string;
  ctaSubject: string;
}) {
  const email = 'info@betterstartusa.org';
  const subject = interpolate(ctaSubject, { title });
  const mailtoHref = `mailto:${email}?subject=${encodeURIComponent(subject)}`;
  return (
    <div className="bg-accent-tint/60 border border-accent/40 rounded-2xl p-6 md:p-7 flex flex-col gap-4">
      <h2 className="text-xl font-extrabold text-navy">{headingLabel}</h2>
      <p className="text-[15px] leading-relaxed text-navy/90">
        {interpolate(body, { email })}
      </p>
      <div>
        <a href={mailtoHref} className="btn-navy inline-flex items-center gap-2">
          <Mail className="w-4 h-4" aria-hidden="true" />
          {ctaLabel}
        </a>
      </div>
    </div>
  );
}

function ClosedPanel({
  status,
  labels,
}: {
  status: OpportunityStatus;
  labels: Record<string, string>;
}) {
  return (
    <div className="bg-mist border border-line rounded-2xl p-6 md:p-7 flex flex-col gap-3">
      <StatusBadge status={status} labels={labels} />
    </div>
  );
}

function formatWindow(opp: OpportunityEntry, locale: string): string {
  const fmt = (iso: string) => formatMonthYear(iso, locale);
  if (!opp.serviceStart && !opp.serviceEnd) return '';
  if (opp.serviceStart && opp.serviceEnd) {
    return `${fmt(opp.serviceStart)} – ${fmt(opp.serviceEnd)}`;
  }
  if (opp.serviceEnd) return fmt(opp.serviceEnd);
  return fmt(opp.serviceStart as string);
}

function formatCapacity(opp: OpportunityEntry, _locale: string): string {
  if (opp.capacityType === 'unlimited') return '—';
  if (opp.capacityType === 'unknown') return '—';
  if (opp.capacityMin !== null && opp.capacityMax !== null) {
    if (opp.capacityMin === opp.capacityMax) return `~${opp.capacityMin}`;
    return `~${opp.capacityMin}–${opp.capacityMax}`;
  }
  if (opp.capacityMax !== null) return `~${opp.capacityMax}`;
  if (opp.capacityMin !== null) return `~${opp.capacityMin}`;
  return '—';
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
