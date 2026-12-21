import React from 'react';
import Link from 'next/link';
import { Target, Users, ShieldCheck, ArrowRight, UserCircle, Scale } from 'lucide-react';
import PageHero from '../PageHero';
import VideoSection from '../VideoSection';
import SeoHead from '../SeoHead';
import { useDict, useLocaleHref, interpolate } from '../../lib/i18n';
import { renderMarkup } from '../../lib/i18n/markup';
import {
  FL_CH_NUMBER,
  FL_FDACS_CHECK_A_CHARITY_URL,
  hasFlRegistrationNumber,
} from '../FloridaSolicitationDisclosure';

const stepHrefs = [
  '/programs/newcomer-orientation',
  '/programs/career-pathways',
  '/programs/hands-on-trade-training',
  '/programs/small-business-support',
];

const valueIcons = [Target, Users, ShieldCheck];

const officerPhotos: Record<string, string | undefined> = {
  'Georgiy Sayapin': '/leadership/georgiy-sayapin.jpg',
  'Георгий Саяпин': '/leadership/georgiy-sayapin.jpg',
  'Ruslan Zaichkou': '/leadership/ruslan-zaichkou.jpg',
  'Руслан Зайчков': '/leadership/ruslan-zaichkou.jpg',
  'Tatsiana Astashonak': '/leadership/tatsiana-astashonak.jpg',
  'Татьяна Асташонок': '/leadership/tatsiana-astashonak.jpg',
};

export default function AboutPage() {
  const dict = useDict();
  const href = useLocaleHref();
  const t = dict.pages.about;

  return (
    <>
      <SeoHead pagePath="/about" title={t.title} description={t.description} />

      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro} />

      <section>
        <div className="container-page py-20 flex flex-wrap items-start gap-x-[72px] gap-y-12">
          <div className="flex-[999_1_560px] min-w-0 flex flex-col gap-12">
            <div className="flex flex-col gap-3.5">
              <h2 className="text-[32px] font-extrabold tracking-tight text-navy">{t.missionHeading}</h2>
              <p className="border-t-[3px] border-red pt-[18px] text-[22px] font-semibold leading-normal text-navy">
                {t.missionBody}
              </p>
            </div>

            <div className="flex flex-col gap-3.5 text-[17px] leading-[1.7]">
              <h2 className="text-[32px] font-extrabold tracking-tight text-navy">{t.serveHeading}</h2>
              <p>{t.serveBody1}</p>
              <p>
                {t.serveBody2Prefix}
                <strong className="text-navy">{t.serveBody2Highlight}</strong>
                {t.serveBody2Suffix}
              </p>
            </div>

            <div className="flex flex-col gap-[18px]">
              <h2 className="text-[32px] font-extrabold tracking-tight text-navy">{t.doHeading}</h2>
              <p className="text-[17px] leading-[1.7]">{t.doBody}</p>
              <ol className="border-t border-line">
                {t.steps.map((s, i) => (
                  <li key={stepHrefs[i]}>
                    <Link
                      href={href(stepHrefs[i])}
                      className="group flex items-center gap-5 py-5 px-1 border-b border-line hover:bg-mist"
                    >
                      <span className="w-11 h-11 flex-shrink-0 rounded-full bg-accent-tint text-red text-[17px] font-extrabold flex items-center justify-center">
                        {i + 1}
                      </span>
                      <span className="flex-grow flex flex-col gap-0.5">
                        <span className="text-lg font-extrabold text-navy">{s.title}</span>
                        <span className="text-[15px] text-slate">{s.text}</span>
                      </span>
                      <ArrowRight className="w-5 h-5 text-red transition-transform group-hover:translate-x-1" />
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <aside className="flex-[1_1_300px] bg-mist rounded-2xl p-8 flex flex-col gap-[18px]">
            <h2 className="eyebrow text-red">{t.registration.heading}</h2>
            <RegistrationField label={t.registration.legalNameLabel} value={t.registration.legalName} />
            <RegistrationField label={t.registration.stateLabel} value={t.registration.stateValue} />
            <RegistrationField label={t.registration.einLabel} value={t.registration.einValue} />
            <div className="flex flex-col gap-1">
              <div className="text-[13px] font-bold text-muted">{t.registration.taxLabel}</div>
              <div className="text-sm leading-relaxed text-navy">{t.registration.taxBody}</div>
            </div>
            <div className="flex flex-col gap-1">
              <div className="text-[13px] font-bold text-muted">{t.registration.flLabel}</div>
              <div className="font-bold text-navy">
                {interpolate(t.registration.flValue, { chNumber: FL_CH_NUMBER })}
              </div>
              {hasFlRegistrationNumber() ? (
                <a
                  href={FL_FDACS_CHECK_A_CHARITY_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[13px] text-red hover:underline"
                >
                  {t.registration.flVerifyLabel} →
                </a>
              ) : null}
            </div>
            <div className="flex flex-col gap-1">
              <div className="text-[13px] font-bold text-muted">{t.registration.contactLabel}</div>
              <a href="mailto:info@betterstartusa.org" className="font-bold text-navy hover:underline">
                info@betterstartusa.org
              </a>
            </div>
            <p className="border-t border-[#D5DCE6] pt-4 text-sm leading-relaxed text-slate">
              {t.registration.annualNote}
            </p>
          </aside>
        </div>
      </section>

      <section className="bg-mist">
        <div className="container-page py-20 flex flex-col gap-9">
          <h2 className="text-4xl font-extrabold tracking-tight text-navy">{t.howHeading}</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {t.values.map((v, i) => {
              const Icon = valueIcons[i] || Target;
              return (
                <div key={v.title} className="bg-white rounded-2xl p-8 flex flex-col gap-3.5">
                  <Icon className="w-8 h-8 text-red" aria-hidden="true" />
                  <h3 className="text-[22px] font-extrabold text-navy">{v.title}</h3>
                  <p className="leading-relaxed text-slate">{v.text}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <VideoSection
        src="/bsusa-fundraising.mp4"
        eyebrow={t.video.eyebrow}
        heading={t.video.heading}
        body={t.video.body}
        cta={{ href: href('/donate'), label: t.video.ctaLabel }}
        bg="bg-white"
        orientation="vertical"
      />

      <section>
        <div className="container-page py-20 flex flex-col gap-9">
          <div className="flex flex-col gap-3.5">
            <h2 className="text-4xl font-extrabold tracking-tight text-navy">{t.leadershipHeading}</h2>
            <p className="max-w-[720px] text-[17px] leading-[1.7] text-slate">{t.leadershipBody}</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {t.officers.map((o) => {
              const photo = officerPhotos[o.name];
              return (
                <div key={o.name} className="bg-mist rounded-2xl overflow-hidden flex flex-col">
                  {photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photo}
                      alt={`${o.name}, ${o.role}`}
                      className="w-full aspect-[4/5] object-cover"
                    />
                  ) : (
                    <div className="w-full aspect-[4/5] bg-accent-tint flex items-center justify-center">
                      <UserCircle className="w-24 h-24 text-red" aria-hidden="true" />
                    </div>
                  )}
                  <div className="flex flex-col gap-1 p-7">
                    <h3 className="text-[22px] font-extrabold text-navy">{o.name}</h3>
                    <p className="text-sm text-slate">{o.role}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section id="non-discrimination" className="bg-mist scroll-mt-24">
        <div className="container-page py-20 flex flex-wrap items-start gap-x-12 gap-y-8">
          <div className="flex-[1_1_280px] flex flex-col gap-3">
            <div className="w-14 h-14 bg-accent-tint rounded-full flex items-center justify-center">
              <Scale className="w-7 h-7 text-red" aria-hidden="true" />
            </div>
            <h2 className="text-4xl font-extrabold tracking-tight text-navy">{t.nondiscrimination.heading}</h2>
          </div>
          <div className="flex-[2_1_480px] flex flex-col gap-4 text-[17px] leading-[1.7] text-slate">
            <p>{t.nondiscrimination.p1}</p>
            <p>
              {t.nondiscrimination.p2Prefix}
              <a href="mailto:info@betterstartusa.org" className="text-red font-semibold hover:underline">
                info@betterstartusa.org
              </a>
              {t.nondiscrimination.p2Suffix}
            </p>
          </div>
        </div>
      </section>

      <section>
        <div className="container-page py-20 flex flex-wrap items-center justify-between gap-x-12 gap-y-6">
          <div className="flex flex-col gap-2.5">
            <h2 className="text-4xl font-extrabold tracking-tight text-navy">{t.getInvolvedHeading}</h2>
            <p className="text-lg text-slate">{t.getInvolvedBody}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href={`${href('/ways-to-help')}#donate`} className="btn-donation text-base py-4 px-7">
              {t.donate}
            </Link>
            <Link href={href('/contact')} className="btn-secondary text-base py-[14px] px-7">
              {t.contactUs}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

function RegistrationField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="text-[13px] font-bold text-muted">{label}</div>
      <div className="font-bold text-navy">{value}</div>
    </div>
  );
}
