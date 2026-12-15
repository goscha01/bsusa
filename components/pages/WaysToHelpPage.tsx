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
              className="btn-primary inline-flex items-center gap-2"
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
          <Link href={href('/donate')} className="btn-primary">{t.donateCta}</Link>
          <Link href="#volunteer" className="btn-outline-light">{dict.common.nav.volunteer}</Link>
          <Link href="#partner" className="btn-outline-light">{dict.common.nav.partners}</Link>
        </nav>
      </PageHero>

      <MissionVideoSection
        t={t.missionVideo}
        programsHref={href('/programs')}
        donateHref={href('/donate')}
      />

      <section id="donate" className="scroll-mt-4">
        <div className="container-page py-[88px] flex flex-wrap items-start gap-x-[72px] gap-y-10">
          <div className="flex-[999_1_520px] min-w-0 flex flex-col gap-[18px]">
            <div className="flex items-center gap-3.5">
              <SectionIcon>
                <Heart className="w-[26px] h-[26px] text-red" aria-hidden="true" />
              </SectionIcon>
              <h2 className="text-4xl md:text-[40px] font-extrabold tracking-[-0.02em] text-navy">{t.donateHeading}</h2>
            </div>
            <p className="text-lg leading-[1.7]">{t.donateBody}</p>
          </div>
          <div className="flex-[1_1_340px] bg-navy text-white rounded-[20px] p-9 flex flex-col gap-4">
            <h3 className="text-[22px] font-extrabold">{t.giveNowHeading}</h3>
            <p className="leading-relaxed text-onnavy">
              {t.giveNowBody}
              <a href="mailto:donations@betterstartusa.org" className="underline hover:no-underline text-accent">
                donations@betterstartusa.org
              </a>
              .
            </p>
            <Link href={href('/donate')} className="btn-primary text-base py-4 mt-1.5">
              {t.donateCta}
              <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
            </Link>
            <div className="mt-2 rounded-xl border border-[#2A3F5F] bg-[#0B1A32] p-4 text-[13px] leading-relaxed text-[#C9D4E5]">
              <p>{t.taxNote}</p>
            </div>
          </div>
        </div>
      </section>

      <section id="volunteer" className="bg-mist scroll-mt-4">
        <div className="container-page py-[88px] flex flex-wrap items-start gap-x-16 gap-y-8">
          <div className="flex-[999_1_520px] min-w-0 flex flex-col gap-[18px]">
            <div className="flex items-center gap-3.5">
              <SectionIcon onMist>
                <Users className="w-[26px] h-[26px] text-red" aria-hidden="true" />
              </SectionIcon>
              <h2 className="text-4xl md:text-[40px] font-extrabold tracking-[-0.02em] text-navy">{t.volunteerHeading}</h2>
            </div>
            <p className="text-lg leading-[1.7]">{t.volunteerBody}</p>
            <div>
              <Link href={href('/volunteer')} className="btn-navy text-base py-4 inline-flex items-center gap-2">
                {t.volunteerCta}
                <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section id="partner" className="scroll-mt-4">
        <div className="container-page py-[88px] flex flex-wrap items-start gap-x-16 gap-y-8">
          <div className="flex-[999_1_520px] min-w-0 flex flex-col gap-[18px]">
            <div className="flex items-center gap-3.5">
              <SectionIcon>
                <HeartHandshake className="w-[26px] h-[26px] text-red" aria-hidden="true" />
              </SectionIcon>
              <h2 className="text-4xl md:text-[40px] font-extrabold tracking-[-0.02em] text-navy">{t.partnerHeading}</h2>
            </div>
            <p className="text-lg leading-[1.7]">{t.partnerBody}</p>
            <div>
              <Link href={href('/partners')} className="btn-outline text-base py-[14px] inline-flex items-center gap-2">
                {t.partnerCta}
                <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
