import React from 'react';
import { ExternalLink, MapPin, Languages } from 'lucide-react';
import { listPublishedPartners, describePartner, type Partner } from '../lib/partners';

interface Labels {
  directoryHeading: string;
  partnersSectionLabel: string;
  resourcesSectionLabel: string;
  emptyStateBody: string;
  visitWebsiteLabel: string;
  categoriesLabel: string;
  countiesLabel: string;
  languagesLabel: string;
}

/**
 * Public Partners + Community Resources directory. Reads the static
 * manifest produced by `scripts/fetch-partners-build.mjs`; renders two
 * sections when there's content, a single informational paragraph
 * otherwise (the "become a partner" inquiry form on the same page
 * covers the empty state well enough that we don't duplicate the CTA).
 */
export default function PartnersDirectory({
  labels,
  locale,
}: {
  labels: Labels;
  locale: 'en' | 'ru' | 'es';
}) {
  const { partners, resources } = listPublishedPartners();
  const total = partners.length + resources.length;

  if (total === 0) {
    return (
      <div className="bg-mist border border-line rounded-2xl p-6 md:p-7 flex flex-col gap-2">
        <h2 className="text-lg font-extrabold text-navy">{labels.directoryHeading}</h2>
        <p className="text-[15px] leading-relaxed text-slate">{labels.emptyStateBody}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <h2 className="text-2xl font-extrabold text-navy">{labels.directoryHeading}</h2>
      {partners.length > 0 && (
        <Section
          sectionLabel={labels.partnersSectionLabel}
          rows={partners}
          labels={labels}
          locale={locale}
        />
      )}
      {resources.length > 0 && (
        <Section
          sectionLabel={labels.resourcesSectionLabel}
          rows={resources}
          labels={labels}
          locale={locale}
        />
      )}
    </div>
  );
}

function Section({
  sectionLabel,
  rows,
  labels,
  locale,
}: {
  sectionLabel: string;
  rows: Partner[];
  labels: Labels;
  locale: 'en' | 'ru' | 'es';
}) {
  return (
    <section className="flex flex-col gap-4">
      <h3 className="eyebrow text-red">{sectionLabel}</h3>
      <ul className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {rows.map((p) => (
          <li key={p.id}>
            <Card partner={p} labels={labels} locale={locale} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Card({
  partner,
  labels,
  locale,
}: {
  partner: Partner;
  labels: Labels;
  locale: 'en' | 'ru' | 'es';
}) {
  const description = describePartner(partner, locale);
  return (
    <article className="h-full bg-white border border-line rounded-2xl p-6 flex flex-col gap-3 hover:border-navy transition-colors">
      <div className="flex items-start gap-3">
        {partner.logoUrl ? (
          // Partner-provided logo. External URL, no Next <Image>
          // (static export requires `images.unoptimized`) — plain <img>.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={partner.logoUrl}
            alt=""
            aria-hidden="true"
            className="w-12 h-12 rounded-lg object-contain bg-mist p-1 shrink-0"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : null}
        <h4 className="text-lg font-extrabold text-navy leading-[1.25]">{partner.legalName}</h4>
      </div>
      {description && <p className="text-[14px] leading-relaxed text-slate">{description}</p>}

      <dl className="flex flex-col gap-1.5 text-[13px] text-ink mt-1">
        {partner.categories.length > 0 && (
          <Row
            icon={<span className="w-[14px] h-[14px] rounded-full bg-accent-tint border border-accent/40" aria-hidden="true" />}
            term={labels.categoriesLabel}
            value={partner.categories.join(', ')}
          />
        )}
        {partner.counties.length > 0 && (
          <Row
            icon={<MapPin className="w-[14px] h-[14px] text-red shrink-0" aria-hidden="true" />}
            term={labels.countiesLabel}
            value={partner.counties.join(', ')}
          />
        )}
        {partner.languages.length > 0 && (
          <Row
            icon={<Languages className="w-[14px] h-[14px] text-red shrink-0" aria-hidden="true" />}
            term={labels.languagesLabel}
            value={partner.languages.map((l) => l.toUpperCase()).join(', ')}
          />
        )}
      </dl>

      {partner.website && (
        <div className="mt-auto pt-2">
          <a
            href={partner.website}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[13px] font-bold text-navy hover:text-red underline decoration-red underline-offset-4"
          >
            {labels.visitWebsiteLabel}
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      )}
    </article>
  );
}

function Row({
  icon,
  term,
  value,
}: {
  icon: React.ReactNode;
  term: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-[3px]">{icon}</span>
      <div className="flex flex-col gap-0.5">
        <dt className="text-[10px] uppercase tracking-wider font-bold text-slate/80">{term}</dt>
        <dd className="text-[13px] leading-snug text-ink">{value}</dd>
      </div>
    </div>
  );
}
