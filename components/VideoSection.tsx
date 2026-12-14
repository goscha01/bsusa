import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

interface VideoSectionProps {
  src: string;
  eyebrow?: string;
  heading: string;
  body?: string;
  cta?: { href: string; label: string };
  /** Tailwind background class for the section wrapper. */
  bg?: string;
  poster?: string;
  /** 'vertical' for 9:16 phone-shot video, 'horizontal' for 16:9. */
  orientation?: "vertical" | "horizontal";
}

/**
 * Single-video, single-CTA promotional section. Native <video controls>,
 * `preload="metadata"` so first frame paints without pulling the whole file.
 * No autoplay (talking-head on a donation page should be user-initiated),
 * no third-party embed (donor privacy + Ad Grants content policies).
 *
 * Vertical videos (9:16, phone-shot) render in a narrow left column so they
 * don't dominate on desktop — portraits feel natural at reading-column width.
 */
export default function VideoSection({
  src,
  eyebrow,
  heading,
  body,
  cta,
  bg = "bg-mist",
  poster,
  orientation = "horizontal",
}: VideoSectionProps) {
  const isVertical = orientation === "vertical";
  return (
    <section className={`${bg} scroll-mt-4`}>
      <div className="container-page py-[72px] flex flex-wrap items-center gap-x-[64px] gap-y-10">
        <div
          className={`${
            isVertical
              ? "flex-[0_1_320px] max-w-[320px] mx-auto"
              : "flex-[1_1_480px]"
          } min-w-0 rounded-2xl overflow-hidden bg-black shadow-lg`}
        >
          <video
            controls
            preload="metadata"
            playsInline
            poster={poster}
            className={`w-full h-auto ${
              isVertical ? "aspect-[9/16]" : "aspect-video"
            } object-cover block`}
          >
            <source src={src} type="video/mp4" />
            Your browser does not support HTML5 video. Please{" "}
            <a href={src} className="underline">download the video</a> to watch it.
          </video>
        </div>
        <div
          className={`${
            isVertical ? "flex-[1_1_380px]" : "flex-[1_1_340px]"
          } flex flex-col gap-4`}
        >
          {eyebrow ? <div className="eyebrow text-red">{eyebrow}</div> : null}
          <h2 className="text-3xl md:text-[34px] font-extrabold tracking-[-0.02em] text-navy">
            {heading}
          </h2>
          {body ? (
            <p className="text-[17px] leading-[1.7] text-slate">{body}</p>
          ) : null}
          {cta ? (
            <Link
              href={cta.href}
              className="btn-primary self-start mt-2 inline-flex items-center gap-2"
            >
              {cta.label}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
