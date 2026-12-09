import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { Heart, ArrowRight, Compass, ClipboardList, Users } from 'lucide-react';
import {
  personalIntegrationPrograms,
  economicDevelopmentPrograms,
  ProgramEntry,
} from '../lib/programs';

const summaries: Record<string, string> = {
  english:
    'Everyday and professional English, conversation practice, pronunciation, and interview communication.',
  'emotional-support':
    'Peer support, one-on-one mentoring, and connections to licensed professionals.',
  'life-in-america':
    'Immigration and legal resources, banking and credit, financial literacy, community integration.',
  career:
    'Resume, interview, foreign-credential guidance, hands-on trade training, and employer introductions.',
  'start-business':
    'Business planning, registration and licensing, setting rates, bookkeeping, and mentorship.',
  'buy-business':
    'Buyer-readiness assessment, ownership models, broker referrals, and E-2 investor-visa education.',
};

function ProgramCard({ program }: { program: ProgramEntry }) {
  const waitlist = program.availability === 'waitlist';
  return (
    <Link
      href={program.href}
      className="group bg-white border border-line rounded-2xl px-7 py-8 flex flex-col gap-4 hover:border-red hover:shadow-md transition"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[22px] font-extrabold leading-tight text-navy">{program.label}</h3>
        {waitlist && (
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-full bg-accent-tint text-navy border border-accent/40">
            Waitlist
          </span>
        )}
      </div>
      <p className="text-[15px] leading-relaxed text-slate flex-grow">{summaries[program.slug]}</p>
      <span className="inline-flex items-center gap-2 text-[15px] font-extrabold text-navy">
        Learn more
        <ArrowRight className="w-[18px] h-[18px] text-red transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  );
}

export default function Home() {
  return (
    <>
      <Head>
        <title>Better Start USA Foundation, Inc. — Build your future in America</title>
        <meta
          name="description"
          content="BSUSA helps immigrants in the United States find their path forward — from first steps in America to professional success and business ownership. Six programs, two paths."
        />
      </Head>

      <section
        className="bsusa-hero relative isolate bg-white bg-no-repeat min-h-[calc(100vh+5px)] -mt-[80px] max-md:bg-[length:300%_auto] max-md:bg-right-bottom md:bg-cover md:bg-[position:85%_100%] lg:bg-[position:95%_100%] xl:bg-right-bottom"
        style={{ backgroundImage: "url('/hero-background.svg?v=1')" }}
      >
        <div className="container-page pt-[128px] pb-10 md:pt-[136px] md:pb-16 lg:pt-[160px] lg:pb-20">
          <div className="max-w-full md:max-w-[55%] md:w-[650px]">
            <div className="flex flex-col gap-6">
              <div className="eyebrow text-red">A better start for newcomers</div>
              <h1 className="text-[30px] md:text-[48px] lg:text-[56px] font-extrabold tracking-[-0.02em] leading-[1.12] text-navy">
                Build your future in America
              </h1>
              <p className="text-[18px] md:text-[19px] lg:text-[20px] leading-[1.6] text-slate">
                From your first steps in the United States to professional success and business
                ownership, Better Start USA helps immigrants find their path forward — with free
                education, mentorship, and connections to independent professionals.
              </p>
              <div className="flex flex-nowrap gap-3 md:gap-3.5 pt-2">
                <Link href="/apply" className="btn-primary text-sm md:text-base px-5 md:px-7 py-3.5 md:py-4 whitespace-nowrap">
                  Find my path
                </Link>
                <Link href="/programs" className="btn-outline text-sm md:text-base px-5 md:px-7 py-[10px] md:py-[14px]">
                  Explore programs
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="container-page py-20 flex flex-wrap gap-x-16 gap-y-6">
          <h2 className="flex-[1_1_240px] eyebrow text-red text-[15px]">Our mission</h2>
          <p className="flex-[999_1_560px] min-w-0 text-2xl md:text-[30px] font-semibold leading-[1.4] tracking-[-0.01em] text-navy">
            We help immigrants and refugees build stable lives in the United States: language, emotional
            support, practical knowledge of everyday life, and the career, entrepreneurship, and
            business-acquisition education they need to become self-sufficient.
          </p>
        </div>
      </section>

      <section className="bg-mist">
        <div className="container-page py-20 flex flex-col gap-10">
          <div className="max-w-[720px] flex flex-col gap-3">
            <div className="eyebrow text-red">Personal Integration</div>
            <h2 className="text-4xl md:text-[42px] font-extrabold tracking-[-0.02em] text-navy">
              Everything you need for your first chapter in America
            </h2>
            <p className="text-lg leading-relaxed text-slate">
              Language, emotional support, and the practical knowledge of how daily life works here.
            </p>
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
            <div className="eyebrow text-red">Economic Development</div>
            <h2 className="text-4xl md:text-[42px] font-extrabold tracking-[-0.02em] text-navy">
              When you&apos;re ready to build something that lasts
            </h2>
            <p className="text-lg leading-relaxed text-slate">
              Employment, entrepreneurship, and business acquisition — with mentorship and neutral
              professional referrals.
            </p>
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
            <div className="eyebrow text-red">How BSUSA works</div>
            <h2 className="text-4xl md:text-[42px] font-extrabold tracking-[-0.02em] text-navy">
              Three steps to the next thing you need
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl p-8 flex flex-col gap-3">
              <ClipboardList className="w-9 h-9 text-red" aria-hidden="true" />
              <h3 className="text-[22px] font-extrabold text-navy">1. Tell us what you need</h3>
              <p className="text-base leading-relaxed text-slate">
                One short form covers every program. You can select more than one.
              </p>
            </div>
            <div className="bg-white rounded-2xl p-8 flex flex-col gap-3">
              <Compass className="w-9 h-9 text-red" aria-hidden="true" />
              <h3 className="text-[22px] font-extrabold text-navy">2. Short assessment</h3>
              <p className="text-base leading-relaxed text-slate">
                A few extra questions about your situation so we can propose a sensible first step.
              </p>
            </div>
            <div className="bg-white rounded-2xl p-8 flex flex-col gap-3">
              <Users className="w-9 h-9 text-red" aria-hidden="true" />
              <h3 className="text-[22px] font-extrabold text-navy">3. Meet a mentor</h3>
              <p className="text-base leading-relaxed text-slate">
                We follow up by email or phone with your next step and introduce you to the right person.
              </p>
            </div>
          </div>
          <div>
            <Link href="/apply" className="btn-primary text-base py-4">
              Find my path
            </Link>
          </div>
        </div>
      </section>

      <section>
        <div className="container-page py-20">
          <div className="bg-accent-tint rounded-3xl px-8 md:px-12 py-14 md:py-16 flex flex-wrap items-center gap-x-16 gap-y-8">
            <div className="flex-[999_1_480px] min-w-0 flex flex-col gap-4">
              <Heart className="w-10 h-10 text-red" aria-hidden="true" />
              <h2 className="text-3xl md:text-[40px] font-extrabold tracking-[-0.02em] text-navy">
                Help a newcomer get started
              </h2>
              <p className="text-lg leading-relaxed text-slate">
                Every workshop, mentor hour, and small business we help launch is paid for by donations
                and the time of volunteers. There are three ways to help.
              </p>
            </div>
            <div className="flex-[1_1_260px] flex flex-col gap-3">
              <Link href="/donate" className="btn-primary text-base py-4">
                Donate
              </Link>
              <Link href="/volunteer" className="btn-navy text-base py-4">
                Volunteer
              </Link>
              <Link href="/partners" className="btn-outline text-base py-[14px]">
                Partner
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
