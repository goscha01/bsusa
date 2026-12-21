import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { Heart, Users, HeartHandshake, ArrowRight } from 'lucide-react';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import { useDict, useLocaleHref } from '../../lib/i18n';
import {
  trackMissionVideoComplete,
  trackMissionVideoPlay,
} from '../../lib/analytics';

function SectionIcon({ children, onMist = false }: { children: React.ReactNode; onMist?: boolean }) {
  return (
    <span className={`w-[52px] h-[52px] rounded-full flex items-center justify-center ${onMist ? 'bg-white' : 'bg-accent-tint'}`}>
      {children}
    </span>
  );
}

/**
 * Mission video section — ways-to-help page only.
 *
 * - ~40% / ~60% split on desktop; stacks (video on top) on mobile.
 * - Portrait video (approved asset: 464x848 native). No crop, no 16:9 frame.
 * - Click-to-play, no autoplay, no third-party embed.
 * - preload="metadata" avoids pulling the full file on initial render.
 * - Fires `mission_video_play` once per page visit on first play +
 *   `mission_video_complete` on end. Both secondary — NOT conversions.
 * - video_language is honest about the audio track (English only today),
 *   regardless of the UI locale the visitor is browsing in.
 */
const MISSION_VIDEO_SRC = '/bsusa-fundraising.mp4';
const MISSION_VIDEO_NAME = 'bsusa_english_mission';
const MISSION_VIDEO_LANGUAGE = 'en';

function MissionVideoSection({
  t,
  programsHref,
  donateHref,
}: {
  t: {
    eyebrow: string;
    heading: string;
    body1: string;
    body2: string;
    primaryCta: string;
    secondaryCta: string;
    videoLabel: string;
  };
  programsHref: string;
  donateHref: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hasPlayed, setHasPlayed] = useState(false);

  function onPlay() {
    if (hasPlayed) return;
    setHasPlayed(true);
    trackMissionVideoPlay({
      videoName: MISSION_VIDEO_NAME,
      videoLanguage: MISSION_VIDEO_LANGUAGE,
      pagePath: '/ways-to-help/',
    });
  }
  function onEnded() {
    trackMissionVideoComplete({
      videoName: MISSION_VIDEO_NAME,
      videoLanguage: MISSION_VIDEO_LANGUAGE,
      pagePath: '/ways-to-help/',
    });
  }

  return (
    <section aria-labelledby="mission-video-heading" className="bg-white scroll-mt-4">
      <div className="container-page py-[72px] flex flex-wrap items-center gap-x-[56px] gap-y-10">
        {/* Video column — ~40% on desktop, stacks on mobile.
            max-w-[380px] keeps portrait proportions from dominating the fold. */}
        <div className="flex-[0_1_380px] max-w-[380px] mx-auto md:mx-0 w-full rounded-2xl overflow-hidden bg-black shadow-lg">
          <video
            ref={videoRef}
            controls
            controlsList="nodownload"
            preload="metadata"
            playsInline
            onPlay={onPlay}
            onEnded={onEnded}
            aria-label={t.videoLabel}
            className="w-full h-auto aspect-[464/848] object-cover block"
          >
            <source src={MISSION_VIDEO_SRC} type="video/mp4" />
            {t.videoLabel}
          </video>
        </div>
        {/* Text + CTA column — ~60%. */}
        <div className="flex-[1_1_480px] flex flex-col gap-4">
          <div className="eyebrow text-red">{t.eyebrow}</div>
          <h2
            id="mission-video-heading"
            className="text-3xl md:text-[36px] font-extrabold tracking-[-0.02em] text-navy"
          >
            {t.heading}
          </h2>
          <p className="text-[17px] leading-[1.7] text-slate">{t.body1}</p>
          <p className="text-[17px] leading-[1.7] text-slate">{t.body2}</p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-2">
            <Link
              href={donateHref}
              className="btn-donation inline-flex items-center gap-2"
            >
              {t.primaryCta}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href={programsHref}
              className="text-[15px] font-bold text-navy underline underline-offset-4 decoration-red hover:text-red"
            >
              {t.secondaryCta}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function WaysToHelpPage() {
  const dict = useDict();
  const href = useLocaleHref();
  const t = dict.pages.waysToHelp;

  return (
    <>
      <SeoHead pagePath="/ways-to-help" title={t.title} description={t.description} />

      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro}>
        <nav aria-label="On this page" className="flex flex-wrap gap-3 pt-3.5">
          <Link href={href('/donate')} className="btn-donation">{t.donateCta}</Link>
          <Link href="#volunteer" className="btn-outline-light">{dict.common.nav.volunteer}</Link>
          <Link href="#partner" className="btn-outline-light">{dict.common.nav.partners}</Link>
        </nav>
      </PageHero>

      <MissionVideoSection
        t={t.missionVideo}
        programsHref={href('/programs')}
        donateHref={href('/donate')}
      />

      <section aria-label="Ways to help" className="bg-mist">
        <div className="container-page py-[72px] flex flex-col gap-10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Donate — visually primary via navy fill. */}
            <article
              id="donate"
              className="scroll-mt-4 bg-navy text-white rounded-2xl p-8 flex flex-col gap-4"
            >
              <SectionIcon>
                <Heart className="w-[26px] h-[26px] text-red" aria-hidden="true" />
              </SectionIcon>
              <h2 className="text-[28px] font-extrabold tracking-[-0.02em]">{t.donateHeading}</h2>
              <p className="text-[15px] leading-[1.65] text-onnavy">{t.donateBody}</p>
              <Link
                href={href('/donate')}
                className="btn-donation text-base py-3.5 mt-auto justify-center"
              >
                {t.donateCta}
                <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
              </Link>
            </article>

            {/* Volunteer. */}
            <article
              id="volunteer"
              className="scroll-mt-4 bg-white rounded-2xl p-8 flex flex-col gap-4 border border-line"
            >
              <SectionIcon onMist>
                <Users className="w-[26px] h-[26px] text-red" aria-hidden="true" />
              </SectionIcon>
              <h2 className="text-[28px] font-extrabold tracking-[-0.02em] text-navy">{t.volunteerHeading}</h2>
              <p className="text-[15px] leading-[1.65] text-slate">{t.volunteerBody}</p>
              <Link
                href={href('/volunteer')}
                className="btn-navy text-base py-3.5 mt-auto justify-center"
              >
                {t.volunteerCta}
                <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
              </Link>
            </article>

            {/* Partner. */}
            <article
              id="partner"
              className="scroll-mt-4 bg-white rounded-2xl p-8 flex flex-col gap-4 border border-line"
            >
              <SectionIcon onMist>
                <HeartHandshake className="w-[26px] h-[26px] text-red" aria-hidden="true" />
              </SectionIcon>
              <h2 className="text-[28px] font-extrabold tracking-[-0.02em] text-navy">{t.partnerHeading}</h2>
              <p className="text-[15px] leading-[1.65] text-slate">{t.partnerBody}</p>
              <Link
                href={href('/partners')}
                className="btn-outline text-base py-[14px] mt-auto justify-center"
              >
                {t.partnerCta}
                <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
              </Link>
            </article>
          </div>

          {/* Full "how to give" + tax note moved below the grid so the three
              ways get equal structural weight; the extra donation detail is
              still one short scroll away without pulling donors back up. */}
          <div className="flex flex-wrap items-start gap-x-10 gap-y-4 max-w-[900px] mx-auto text-[13px] leading-relaxed text-slate">
            <p className="flex-[1_1_320px]">
              {t.giveNowBody}
              <a href="mailto:donations@betterstartusa.org" className="underline hover:no-underline font-semibold text-navy">
                donations@betterstartusa.org
              </a>
              .
            </p>
            <p className="flex-[1_1_320px]">{t.taxNote}</p>
          </div>
        </div>
      </section>

      {/* Donate / Volunteer / Partner condensed into the single 3-up grid
          above. Original anchor ids (#donate, #volunteer, #partner) live on
          the grid <article> elements so the hero's on-page nav still works. */}
    </>
  );
}
