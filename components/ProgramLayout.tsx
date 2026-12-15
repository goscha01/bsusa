import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  CheckCircle2,
  LucideIcon,
  Languages,
  MessageCircle,
  Mic,
  HeartHandshake,
  Users,
  LifeBuoy,
  Compass,
  MapPin,
  Briefcase,
  FileCheck,
  Hammer,
  ShieldCheck,
  HardHat,
  Store,
  FileText,
  Calculator,
  Rocket,
  Building2,
  Scale,
  AlertCircle,
} from 'lucide-react';
import PageHero from './PageHero';
import SeoHead from './SeoHead';
import { programs as allPrograms, getProgramBySlug } from '../lib/programs';
import { setApplyPreselect } from '../lib/applyPreselect';
import { useDict, useLocale, useLocaleHref, interpolate, stripLocaleFromPath } from '../lib/i18n';
import { renderMarkup } from '../lib/i18n/markup';

/**
 * Icon registry — program slug → hero icon, plus a feature-key registry for
 * the "features" grid at the bottom of the page. Keys are stable across
 * locales (they live in programs.json alongside the strings).
 */
const HERO_ICONS: Record<string, LucideIcon> = {
  english: Languages,
  'emotional-support': HeartHandshake,
  'life-in-america': Compass,
  career: Briefcase,
  'start-business': Store,
  'buy-business': Building2,
};

const FEATURE_ICONS: Record<string, LucideIcon> = {
  // english
  'small-groups': MessageCircle,
  'one-on-one': Mic,
  bilingual: Languages,
  // emotional-support
  'peer-groups': Users,
  care: LifeBuoy,
  // life-in-america
  workshops: Users,
  mentoring: Compass,
  // career
  'one-advisor': Compass,
  'written-plan': FileCheck,
  'follow-through': Briefcase,
  trainers: HardHat,
  safety: ShieldCheck,
  'pro-standards': Hammer,
  // start-business
  paperwork: FileText,
  numbers: Calculator,
  yours: Rocket,
  // buy-business
  education: Users,
  independent: Scale,
  decision: Briefcase,
};

export interface ProgramLayoutProps {
  slug: string;
  listStyle?: 'rows' | 'cards';
  /** Only used by emotional-support — raw string with **bold** markers. */
  showCallout?: boolean;
  /** Buy-business price-tier section. */
  showPriceTiers?: boolean;
  /** Buy-business + start-business extra text section. */
  showExtra?: boolean;
  /** Buy-business E-2 info block. */
  showE2Note?: boolean;
  /** Start-business has a second who-it's-for paragraph. */
  showWhoItIsForSecond?: boolean;
  /** Programs that take waitlist get this messaging block. */
  showAvailabilityNote?: boolean;
  /** Some programs expose a "teach this" volunteer CTA. */
  showVolunteerCta?: boolean;
  /** Life-in-America uses "intro" above the features grid. */
  showFeaturesIntro?: boolean;
}

/**
 * Data-driven program page. All content comes from
 * `dict.programs[slug]` + `dict.programs.common`. The only non-translatable
 * inputs are the slug, category, and layout toggles.
 */
export default function ProgramLayout({
  slug,
  listStyle,
  showCallout,
  showPriceTiers,
  showExtra,
  showE2Note,
  showWhoItIsForSecond,
  showAvailabilityNote,
  showVolunteerCta,
  showFeaturesIntro,
}: ProgramLayoutProps) {
  const router = useRouter();
  const dict = useDict();
  const locale = useLocale();
  const href = useLocaleHref();
  const common = dict.programs.common;
  const p = dict.programs[slug as keyof typeof dict.programs] as any;
  const programMeta = getProgramBySlug(slug);
  const HeroIcon = HERO_ICONS[slug] || Users;

  const basePath = stripLocaleFromPath(router.pathname);
  const category = programMeta
    ? dict.common.categories[programMeta.category]
    : '';

  function goToApply(e: React.MouseEvent) {
    e.preventDefault();
    if (getProgramBySlug(slug)) {
      setApplyPreselect(slug);
    }
    router.push(href('/apply/'));
  }

  const actualListStyle = listStyle || (p?.listStyle as 'rows' | 'cards' | undefined) || 'rows';

  return (
    <>
      <SeoHead
        pagePath={`/programs/${slug}`}
        title={`${p.title} — Better Start USA Foundation, Inc.`}
        description={p.description}
      />

      <PageHero
        eyebrow={interpolate(common.programCategoryLabel, { category })}
        title={p.title}
        intro={p.description}
        aside={
          <div className="hidden md:flex flex-none w-[168px] h-[168px] rounded-full border-[3px] border-red items-center justify-center">
            <HeroIcon className="w-[76px] h-[76px] text-white" strokeWidth={1.6} aria-hidden="true" />
          </div>
        }
      />

      <nav aria-label={common.allProgramsNav} className="bg-white border-b border-line">
        <div className="container-page flex flex-wrap gap-x-6 gap-y-0 overflow-x-auto">
          {allPrograms.map((prog) => {
            const active = basePath === prog.href || basePath === `${prog.href}/`;
            const label = dict.common.programLabels[prog.slug as keyof typeof dict.common.programLabels] || prog.label;
            return (
              <Link
                key={prog.href}
                href={href(prog.href)}
                aria-current={active ? 'page' : undefined}
                className={`pt-5 pb-4 text-[14px] font-bold border-b-[3px] whitespace-nowrap ${
                  active ? 'text-navy border-red' : 'text-muted border-transparent hover:text-navy'
                }`}
              >
                {label}
              </Link>
            );
          })}
        </div>
      </nav>

      <section>
        <div className="container-page pt-16 pb-20 flex flex-wrap items-start gap-x-[72px] gap-y-12">
          <div className="flex-[999_1_560px] min-w-0 flex flex-col gap-12">
            <div className="flex flex-col gap-3.5">
              <h2 className="text-[32px] font-extrabold tracking-tight text-navy">{common.whoItIsForHeading}</h2>
              <div className="flex flex-col gap-3.5 text-[17px] leading-[1.7]">
                <p>{renderMarkup(p.whoItIsFor)}</p>
                {showWhoItIsForSecond && p.whoItIsForSecond && <p>{renderMarkup(p.whoItIsForSecond)}</p>}
                {showCallout && p.whoItIsForCallout && (
                  <p className="rounded-xl bg-accent-tint/70 border border-accent/30 p-5 text-base leading-[1.65] flex gap-3 items-start">
                    <AlertCircle className="w-5 h-5 mt-0.5 text-red shrink-0" aria-hidden="true" />
                    <span>{renderMarkup(p.whoItIsForCallout)}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2.5">
                <h2 className="text-[32px] font-extrabold tracking-tight text-navy">{p.listTitle}</h2>
              </div>
              {actualListStyle === 'cards' ? (
                <ul className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-3.5">
                  {p.items.map((it: { label: string; text: string }) => (
                    <li key={it.label} className="flex flex-col gap-2 bg-mist rounded-[14px] p-6">
                      <CheckCircle2 className="w-6 h-6 text-red" aria-hidden="true" />
                      <h3 className="text-lg font-extrabold leading-snug text-navy">{it.label}</h3>
                      <p className="text-[15px] leading-relaxed text-slate">{it.text}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className="flex flex-col gap-3.5">
                  {p.items.map((it: { label: string; text: string }) => (
                    <li key={it.label} className="flex gap-4 items-start bg-mist rounded-[14px] px-6 py-[22px]">
                      <CheckCircle2 className="w-6 h-6 flex-shrink-0 mt-0.5 text-red" aria-hidden="true" />
                      <p className="text-base leading-[1.65]">
                        <strong className="text-navy">{it.label}</strong> {it.text}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {showExtra && p.extraHeading && (
              <div className="flex flex-col gap-3.5">
                <h2 className="text-[32px] font-extrabold tracking-tight text-navy">{p.extraHeading}</h2>
                {p.extraBody.split(/\n\n+/).map((para: string, i: number) => (
                  <p key={i} className="text-[17px] leading-[1.7]">{renderMarkup(para)}</p>
                ))}
              </div>
            )}

            {showPriceTiers && p.priceTiers && (
              <div className="flex flex-col gap-5">
                <h2 className="text-[32px] font-extrabold tracking-tight text-navy">{p.priceTiersHeading}</h2>
                <p className="text-[17px] leading-[1.7]">{renderMarkup(p.priceTiersIntro)}</p>
                <ul className="flex flex-col gap-3.5">
                  {p.priceTiers.map((tier: { range: string; label: string; text: string }) => (
                    <li key={tier.range} className="flex gap-4 items-start bg-mist rounded-[14px] px-6 py-[22px]">
                      <span className="text-2xl font-extrabold text-red shrink-0">{tier.range}</span>
                      <p className="text-base leading-[1.65]">
                        <strong className="text-navy">{tier.label}</strong> {tier.text}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {showE2Note && p.e2NoteHeading && (
              <div className="mt-2 rounded-xl border border-line bg-white p-6">
                <h3 className="text-[22px] font-extrabold text-navy mb-2">{p.e2NoteHeading}</h3>
                <p className="text-base leading-[1.65] text-slate">
                  {renderMarkup(p.e2NoteBody)}{' '}
                  <Link
                    href={`${href('/apply/')}?program=${slug}`}
                    className="font-bold text-navy underline decoration-red underline-offset-4"
                  >
                    {p.e2NoteLink}
                  </Link>
                  {p.e2NoteLinkSuffix}
                </p>
              </div>
            )}
          </div>

          <aside className="flex-[1_1_300px] flex flex-col gap-4 lg:sticky lg:top-6">
            <div className="border border-line rounded-2xl p-7 flex flex-col gap-2">
              <h2 className="eyebrow text-red">{common.costEyebrow}</h2>
              <div className="text-4xl font-extrabold tracking-tight text-navy">{p.cost.headline}</div>
              <p className="text-[15px] leading-relaxed text-slate">{p.cost.text}</p>
            </div>
            {showAvailabilityNote && p.availabilityNote && (
              <div className="border border-accent/50 bg-accent-tint rounded-2xl p-5 text-[14px] leading-[1.6] text-navy">
                {renderMarkup(p.availabilityNote)}
              </div>
            )}
            <div className="bg-navy text-white rounded-2xl p-7 flex flex-col gap-3">
              <h3 className="text-[22px] font-extrabold">{p.cta.title}</h3>
              <p className="text-[15px] leading-relaxed text-onnavy">{p.cta.text}</p>
              <a href={href('/apply/')} onClick={goToApply} className="btn-primary mt-1.5">
                {p.cta.label || common.applyNowDefault}
              </a>
              <Link href={href('/contact')} className="btn-outline-light text-sm">
                {common.ctaMessageLink}
              </Link>
            </div>
            {showVolunteerCta && p.volunteerCta && (
              <div className="border border-line rounded-2xl p-5 flex flex-col gap-2">
                <h3 className="text-[16px] font-extrabold text-navy">{common.canYouHelpHeading}</h3>
                <p className="text-[13px] leading-relaxed text-slate">{common.canYouHelpBody}</p>
                <Link href={href('/volunteer')} className="btn-outline text-[13px] py-2">
                  {p.volunteerCta}
                </Link>
              </div>
            )}
          </aside>
        </div>
      </section>

      <section className="bg-mist">
        <div className="container-page pt-20 pb-24 flex flex-col gap-8">
          <div className="flex flex-col gap-2.5">
            <h2 className="text-4xl font-extrabold tracking-tight text-navy">{p.featuresTitle}</h2>
            {showFeaturesIntro && p.featuresIntro && (
              <p className="text-[17px] text-slate">{p.featuresIntro}</p>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {p.features.map((f: { key: string; title: string; text: string }) => {
              const FIcon = FEATURE_ICONS[f.key] || Users;
              return (
                <div key={f.key} className="bg-white rounded-2xl p-8 flex flex-col gap-3.5">
                  <FIcon className="w-8 h-8 text-red" aria-hidden="true" />
                  <h3 className="text-[22px] font-extrabold text-navy">{f.title}</h3>
                  <p className="text-base leading-relaxed text-slate">{f.text}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
