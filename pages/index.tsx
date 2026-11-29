import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { Heart, ArrowRight } from 'lucide-react';

const programs = [
  {
    title: 'Newcomer Orientation',
    href: '/programs/newcomer-orientation',
    summary:
      'Workshops, mentoring, and peer support groups that help newcomers understand how everyday life works in the United States: workplace culture, local services, community resources, and practical next steps.',
  },
  {
    title: 'Career Pathways',
    href: '/programs/career-pathways',
    summary:
      'One-on-one guidance that helps participants assess their skills and prior experience, explore realistic career directions, learn how foreign credentials can be evaluated, and connect with training providers and employers.',
  },
  {
    title: 'Hands-On Trade Training',
    href: '/programs/hands-on-trade-training',
    summary:
      'Practical workshops and mentoring in accessible trades, including home service work, led by experienced volunteer practitioners with a focus on safety and professional standards.',
  },
  {
    title: 'Small Business Support',
    href: '/programs/small-business-support',
    summary:
      'Guidance for participants who choose self-employment: registering a business, licensing and insurance requirements, setting rates for their own work, and basic bookkeeping.',
  },
];

export default function Home() {
  return (
    <>
      <Head>
        <title>Better Start USA Foundation, Inc. — Adult education for immigrants and refugees</title>
        <meta
          name="description"
          content="BSUSA provides adult education to immigrants and refugees in the U.S.: orientation to American life and work, career guidance, hands-on trade training, and small business support."
        />
      </Head>

      <section className="relative overflow-hidden">
        {/* Flag + stars backdrop is rendered at Layout level so it extends
            behind the transparent home header. Dimmed on mobile. */}
        {/* Bottom waves: rendered here inside the hero at full opacity so
            the navy + red lines stay sharp (like the business card), not
            scaled up / faded by the Layout backdrop on mobile. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/hero-waves.svg?v=4"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 w-full h-[90px] md:h-[140px] lg:h-[180px] z-0"
          style={{ objectPosition: 'right bottom' }}
        />
        <div className="relative container-page pt-8 pb-20 md:pt-16 md:pb-32 lg:pt-24 lg:pb-44 min-h-[560px] md:min-h-[640px] lg:min-h-[760px] flex flex-wrap items-start gap-x-16 gap-y-12">
          <div className="flex-[999_1_520px] min-w-0 flex flex-col gap-6">
            <div className="eyebrow text-red">Adult education for newcomers</div>
            <h1 className="text-4xl md:text-[56px] font-extrabold tracking-[-0.025em] leading-[1.06] text-navy">
              A better start for immigrants and refugees in the United States
            </h1>
            <p className="max-w-[620px] text-lg md:text-[19px] leading-relaxed text-slate">
              Better Start USA Foundation, Inc. (BSUSA) provides adult education to newcomers: workshops on
              American life and work, career guidance, hands-on training in trades, job readiness, and
              self-employment skills — so people can become self-sufficient.
            </p>
            <div className="flex flex-nowrap gap-3 md:gap-3.5 pt-2">
              <Link
                href="/programs/newcomer-orientation"
                className="inline-flex items-center justify-center gap-2 bg-accent hover:bg-accent-dark text-navy font-extrabold rounded-full transition-colors duration-200 text-sm md:text-base px-5 md:px-7 py-3.5 md:py-4 whitespace-nowrap"
              >
                Explore our programs
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="container-page py-24 flex flex-wrap gap-x-16 gap-y-6">
          <h2 className="flex-[1_1_240px] eyebrow text-red text-[15px]">Our mission</h2>
          <p className="flex-[999_1_560px] min-w-0 text-2xl md:text-[30px] font-semibold leading-[1.4] tracking-[-0.01em] text-navy">
            We provide adult education to immigrants and refugees in the U.S.: workshops on American life
            and work, career guidance, hands-on training in trades, job readiness, and self-employment
            skills, so they can become self-sufficient.
          </p>
        </div>
      </section>

      <section className="bg-mist">
        <div className="container-page py-24 flex flex-col gap-12">
          <div className="max-w-[640px] flex flex-col gap-3">
            <h2 className="text-4xl md:text-[42px] font-extrabold tracking-[-0.02em] text-navy">What we offer</h2>
            <p className="text-lg leading-relaxed text-slate">
              Four programs, each built around a different step on the way to self-sufficiency.
            </p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(250px,1fr))] gap-6">
            {programs.map((p, i) => (
              <Link
                key={p.href}
                href={p.href}
                className="group bg-white border border-line rounded-2xl px-7 py-8 flex flex-col gap-4 hover:border-red hover:shadow-md transition"
              >
                <div className="eyebrow text-red">Step {i + 1}</div>
                <h3 className="text-[22px] font-extrabold leading-tight text-navy">{p.title}</h3>
                <p className="text-[15px] leading-relaxed text-slate flex-grow">{p.summary}</p>
                <span className="inline-flex items-center gap-2 text-[15px] font-extrabold text-navy">
                  Learn more
                  <ArrowRight className="w-[18px] h-[18px] text-red transition-transform group-hover:translate-x-1" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="container-page py-24">
          <div className="bg-accent-tint rounded-3xl px-8 md:px-12 py-14 md:py-16 flex flex-wrap items-center gap-x-16 gap-y-8">
            <div className="flex-[999_1_480px] min-w-0 flex flex-col gap-4">
              <Heart className="w-10 h-10 text-red" aria-hidden="true" />
              <h2 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.02em] text-navy">
                Help a newcomer get started
              </h2>
              <p className="text-lg leading-relaxed text-slate">
                Every workshop, mentor hour, and small business we help launch is powered by the time of
                volunteers and partners. There are two ways to help.
              </p>
            </div>
            <div className="flex-[1_1_260px] flex flex-col gap-3">
              <Link href="/ways-to-help#volunteer" className="btn-navy text-base py-4">
                Volunteer
              </Link>
              <Link href="/ways-to-help#partner" className="btn-outline text-base py-[14px]">
                Partner
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
