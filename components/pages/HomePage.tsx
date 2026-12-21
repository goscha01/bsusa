import React from 'react';
import Link from 'next/link';
import { Heart, ArrowRight, Compass, ClipboardList, Users } from 'lucide-react';
import {
  personalIntegrationPrograms,
  economicDevelopmentPrograms,
  ProgramEntry,
} from '../../lib/programs';
import { useDict, useLocale, useLocaleHref } from '../../lib/i18n';
import SeoHead from '../SeoHead';
import StoryCard from '../StoryCard';
import { listFeaturedStories } from '../../lib/stories';
import { getImpactSnapshot, describeManual } from '../../lib/impact';

function ProgramCard({ program }: { program: ProgramEntry }) {
  const dict = useDict();
  const href = useLocaleHref();
  const waitlist = program.availability === 'waitlist';
  const label = dict.common.programLabels[program.slug as keyof typeof dict.common.programLabels] || program.label;
  const summary = dict.pages.home.programSummaries[
    program.slug as keyof typeof dict.pages.home.programSummaries
  ];
  return (
    <Link
      href={href(program.href)}
      className="group bg-white border border-line rounded-2xl px-7 py-8 flex flex-col gap-4 hover:border-red hover:shadow-md transition"
    >
      <div className="flex items-start justify-between gap-3 min-w-0">
        <h3 className="min-w-0 break-words text-[22px] font-extrabold leading-tight text-navy">{label}</h3>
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

export default function HomePage() {
  const dict = useDict();
  const href = useLocaleHref();
  const locale = useLocale() as 'en' | 'ru' | 'es';
  const featuredStories = listFeaturedStories(3);
  const impact = getImpactSnapshot();
  // Pick up to 4 figures for the homepage band — manual public-visible
  // metrics first (operator-curated), then fall through to the two
  // most-concrete computed ones. Only include non-zero values.
  const homepageMetrics: Array<{ label: string; value: string }> = [];
  for (const m of impact.manual.slice(0, 4)) {
    const content = describeManual(m, locale);
    const v = typeof m.value === 'number' ? m.value.toLocaleString(locale) : (m.value || '');
    if (!v) continue;
    homepageMetrics.push({ label: content.label || m.slug, value: m.unit ? `${v} ${m.unit}` : v });
  }
  if (homepageMetrics.length < 4 && impact.computed) {
    const fallbackOrder: Array<keyof typeof impact.computed> = [
      'uniqueFamiliesSupported',
      'placementsConfirmed',
      'activePartners',
      'activeOpportunities',
    ];
    for (const key of fallbackOrder) {
      if (homepageMetrics.length >= 4) break;
      const v = impact.computed[key];
      if (!v) continue;
      homepageMetrics.push({
        label: dict.pages.impact.metricLabels[key as keyof typeof dict.pages.impact.metricLabels] || String(key),
        value: v.toLocaleString(locale),
      });
    }
  }
  const t = dict.pages.home;

  return (
    <>
      <SeoHead pagePath="/" title={t.title} description={t.description} />

      {/* ============ Hero ============
          - Viewport-relative min-height (100svh − sticky header). svh avoids
            mobile browser-chrome jitter. Natural expansion for longer
            translations / short screens — content block can grow past
            min-height.
          - Two FULL-BLEED decorative layers, both anchored to the hero
            section (which spans the viewport, no max-width). Only the
            foreground content is inside `container-page`.
          - Waves use a viewport-relative height (~18vh, bounded 96–220 px)
            and object-fit:cover so they always span the full viewport
            width — never clip to the content container.
          - Flag has an inline style-driven bottom offset equal to the wave
            reserve, so on mobile its lower edge meets the top of the wave
            band instead of floating isolated in the upper-right.
          - `--bsusa-wave-h` is the single source of truth for the wave
            reserve and content clearance. */}
      <section
        aria-label="Hero"
        className="bsusa-hero relative isolate overflow-hidden bg-white"
        style={{
          minHeight: 'calc(100svh - var(--bsusa-header-h))',
          // Wave band height, viewport-relative with bounds. Used by both
          // the waves themselves and the CTA clearance below.
          ['--bsusa-wave-h' as any]: 'clamp(96px, 18vh, 220px)',
        }}
      >
        {/* Flag layer — full-bleed, anchored right. Height spans from the
            top of the hero down to the top of the wave band so the flag's
            bottom edge visually connects to the waves at every width. */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-0"
          style={{ bottom: 'var(--bsusa-wave-h)' }}
          aria-hidden="true"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/hero-flag-only.svg?v=3"
            alt=""
            className="absolute right-0 top-0 h-full w-auto max-w-none object-contain object-right opacity-70 md:opacity-100"
            style={{ aspectRatio: '774 / 790' }}
          />
        </div>

        {/* Bottom-waves layer — full viewport width, viewport-relative
            height. The waves SVG uses `preserveAspectRatio="none"` so it
            stretches to exactly fill its container on every viewport.
            Non-uniform scaling is safe here: the paths are abstract
            curves with no stars/geometry that could appear distorted,
            and letting them stretch is what keeps the navy and red
            waves continuous from the left viewport edge to the right
            at every width — including ultrawide (2560+), where
            aspect-preserving `cover` previously cropped the upper
            contours and exposed flat closing edges. */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10"
          style={{ height: 'var(--bsusa-wave-h)' }}
          aria-hidden="true"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/hero-bottom-waves.svg?v=3"
            alt=""
            className="block w-full h-full"
          />
        </div>

        {/* Content column — inside container-page (left-aligned, max-width
            constrained). Reserved bottom clearance = wave height + extra
            gap so CTAs never intersect waves. Vertical balance: a `pt`
            that's roughly half the reserved `pb` keeps content biased
            slightly above center of the usable area. */}
        <div
          className="container-page relative z-20 flex flex-col justify-center"
          style={{
            minHeight: 'calc(100svh - var(--bsusa-header-h))',
            paddingTop: 'clamp(24px, 6vh, 72px)',
            paddingBottom: 'calc(var(--bsusa-wave-h) + clamp(24px, 6vh, 72px))',
          }}
        >
          <div className="max-w-full md:max-w-[58%] lg:max-w-[55%] xl:max-w-[640px] flex flex-col gap-5 md:gap-6">
            <div className="eyebrow text-red">{t.heroEyebrow}</div>
            <h1 className="text-[30px] sm:text-[36px] md:text-[48px] lg:text-[56px] font-extrabold tracking-[-0.02em] leading-[1.12] text-navy">
              {t.heroTitle}
            </h1>
            <p className="text-[17px] md:text-[19px] lg:text-[20px] leading-[1.6] text-slate max-w-[62ch]">
              {t.heroIntro}
            </p>
            {/* CTAs — intrinsic widths (content-based). Horizontal row when
                both labels fit on one line; stacks only when the narrow
                container forces a wrap. When stacked, the CTA group is
                capped at ~320px so neither button becomes an awkward
                full-bleed slab. */}
            <div className="flex flex-wrap gap-3 pt-1 max-w-[320px] sm:max-w-none">
              <Link
                href={href('/apply')}
                className="btn-primary text-base px-7 py-[14px] whitespace-nowrap"
              >
                {dict.common.buttons.findMyPath}
              </Link>
              <Link
                href={href('/programs')}
                className="btn-secondary text-base px-7 py-[12px] whitespace-nowrap"
              >
                {dict.common.buttons.explorePrograms}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="container-page py-20 flex flex-wrap gap-x-16 gap-y-6">
          <h2 className="flex-[1_1_240px] eyebrow text-red text-[15px]">{t.missionEyebrow}</h2>
          <p className="flex-[999_1_560px] min-w-0 text-2xl md:text-[30px] font-semibold leading-[1.4] tracking-[-0.01em] text-navy">
            {t.missionBody}
          </p>
        </div>
      </section>

      <section className="bg-mist">
        <div className="container-page py-20 flex flex-col gap-10">
          <div className="max-w-[720px] flex flex-col gap-3">
            <div className="eyebrow text-red">{t.personalEyebrow}</div>
            <h2 className="text-4xl md:text-[42px] font-extrabold tracking-[-0.02em] text-navy">
              {t.personalTitle}
            </h2>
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
            <h2 className="text-4xl md:text-[42px] font-extrabold tracking-[-0.02em] text-navy">
              {t.economicTitle}
            </h2>
            <p className="text-lg leading-relaxed text-slate">{t.economicBody}</p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-6">
            {economicDevelopmentPrograms.map((p) => (
              <ProgramCard key={p.slug} program={p} />
            ))}
          </div>
        </div>
      </section>

      <section className="bg-mist">
        <div className="container-page py-20 flex flex-col gap-10">
          <div className="max-w-[720px] flex flex-col gap-3">
            <div className="eyebrow text-red">{t.stepsEyebrow}</div>
            <h2 className="text-4xl md:text-[42px] font-extrabold tracking-[-0.02em] text-navy">
              {t.stepsTitle}
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl p-8 flex flex-col gap-3">
              <ClipboardList className="w-9 h-9 text-red" aria-hidden="true" />
              <h3 className="text-[22px] font-extrabold text-navy">{t.step1Title}</h3>
              <p className="text-base leading-relaxed text-slate">{t.step1Body}</p>
            </div>
            <div className="bg-white rounded-2xl p-8 flex flex-col gap-3">
              <Compass className="w-9 h-9 text-red" aria-hidden="true" />
              <h3 className="text-[22px] font-extrabold text-navy">{t.step2Title}</h3>
              <p className="text-base leading-relaxed text-slate">{t.step2Body}</p>
            </div>
            <div className="bg-white rounded-2xl p-8 flex flex-col gap-3">
              <Users className="w-9 h-9 text-red" aria-hidden="true" />
              <h3 className="text-[22px] font-extrabold text-navy">{t.step3Title}</h3>
              <p className="text-base leading-relaxed text-slate">{t.step3Body}</p>
            </div>
          </div>
          <div>
            <Link href={href('/apply')} className="btn-primary text-base py-4">
              {dict.common.buttons.findMyPath}
            </Link>
          </div>
        </div>
      </section>

      {/* Verified impact band. Spec §3: hide entirely when there are
          no figures — no fabricated numbers. */}
      {homepageMetrics.length > 0 && (
        <section>
          <div className="container-page py-14 md:py-16 flex flex-col gap-6">
            <div className="flex items-end justify-between flex-wrap gap-3">
              <h2 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.02em] text-navy">
                {dict.pages.impact.homepageHeading}
              </h2>
              <Link href={href('/impact')} className="text-[14px] font-bold text-navy hover:text-red underline decoration-red underline-offset-4">
                {dict.pages.impact.homepageCtaLabel} →
              </Link>
            </div>
            <ul className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {homepageMetrics.map((m) => (
                <li key={m.label} className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-1 text-center">
                  <div className="text-[32px] md:text-[36px] font-extrabold text-red leading-none">{m.value}</div>
                  <div className="text-[12px] uppercase tracking-wider font-bold text-slate/80">{m.label}</div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Featured stories. Spec §7: hide the block entirely when there
          are no published featured stories — no empty carousel. */}
      {featuredStories.length > 0 && (
        <section className="bg-mist">
          <div className="container-page py-16 md:py-20 flex flex-col gap-8">
            <div className="flex items-end justify-between flex-wrap gap-3">
              <h2 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.02em] text-navy">
                {dict.pages.stories.index.heroTitle}
              </h2>
              <Link href={href('/stories')} className="text-[14px] font-bold text-navy hover:text-red underline decoration-red underline-offset-4">
                {dict.pages.stories.index.heroTitle} →
              </Link>
            </div>
            <ul className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {featuredStories.map((s) => (
                <li key={s.id}>
                  <StoryCard story={s} locale={locale} anonymousLabel={dict.pages.stories.index.anonymousLabel} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section>
        <div className="container-page py-20">
          <div className="bg-accent-tint rounded-3xl px-8 md:px-12 py-14 md:py-16 flex flex-wrap items-center gap-x-16 gap-y-8">
            <div className="flex-[999_1_480px] min-w-0 flex flex-col gap-4">
              <Heart className="w-10 h-10 text-red" aria-hidden="true" />
              <h2 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.02em] text-navy">
                {t.ctaTitle}
              </h2>
              <p className="text-lg leading-relaxed text-slate">{t.ctaBody}</p>
            </div>
            <div className="flex-[1_1_260px] flex flex-col gap-3">
              <Link href={href('/donate')} className="btn-donation text-base py-4">{t.ctaDonate}</Link>
              <Link href={href('/volunteer')} className="btn-primary text-base py-4">{t.ctaVolunteer}</Link>
              <Link href={href('/partners')} className="btn-secondary text-base py-[14px]">{t.ctaPartner}</Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
