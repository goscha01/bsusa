import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import PageHero from '../../components/PageHero';
import {
  personalIntegrationPrograms,
  economicDevelopmentPrograms,
  ProgramEntry,
} from '../../lib/programs';

const summaries: Record<string, string> = {
  english:
    'Everyday and professional English, conversation practice, pronunciation, and interview communication, led by volunteer instructors.',
  'emotional-support':
    'Peer support groups, one-on-one mentoring, and connections to licensed professionals for immigrants adjusting to life in a new country.',
  'life-in-america':
    'Community integration, immigration and legal information, banking and credit, financial literacy, and practical everyday guidance.',
  career:
    'Employment readiness: resume preparation, interviews, foreign-credential guidance, hands-on trade training, and employer introductions.',
  'start-business':
    'Entrepreneurship education: choosing a model, planning, registration and licensing, setting rates, bookkeeping, and mentorship.',
  'buy-business':
    'Business acquisition education: buyer-readiness assessment, ownership models, broker referrals, and E-2 investor-visa educational information.',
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

export default function Programs() {
  return (
    <>
      <Head>
        <title>Programs — Better Start USA Foundation, Inc.</title>
        <meta
          name="description"
          content="Six programs across two categories: Personal Integration (English, emotional well-being, life in America) and Economic Development (career, start a business, buy a business)."
        />
      </Head>

      <PageHero
        eyebrow="Our programs"
        title="Six programs. Two paths forward."
        intro="Personal Integration helps newcomers build a stable foundation. Economic Development helps them move toward employment, self-employment, or business ownership. Participants can take part in more than one."
      />

      <section className="bg-mist">
        <div className="container-page py-20 flex flex-col gap-10">
          <div className="max-w-[720px] flex flex-col gap-3">
            <div className="eyebrow text-red">Personal Integration</div>
            <h2 className="text-[32px] font-extrabold tracking-tight text-navy">
              Everything you need for your first chapter in America
            </h2>
            <p className="text-lg leading-relaxed text-slate">
              Language, emotional support, and the practical knowledge of how daily life works in the
              United States.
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
            <h2 className="text-[32px] font-extrabold tracking-tight text-navy">
              When you&apos;re ready to build something that lasts
            </h2>
            <p className="text-lg leading-relaxed text-slate">
              Employment readiness, entrepreneurship, and business acquisition — with mentorship and
              neutral professional referrals.
            </p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-6">
            {economicDevelopmentPrograms.map((p) => (
              <ProgramCard key={p.slug} program={p} />
            ))}
          </div>
        </div>
      </section>

      <section className="bg-accent-tint">
        <div className="container-page py-16 flex flex-wrap items-center gap-x-16 gap-y-6">
          <div className="flex-[999_1_460px] min-w-0 flex flex-col gap-3">
            <h2 className="text-3xl font-extrabold tracking-tight text-navy">
              Not sure where to start?
            </h2>
            <p className="text-lg leading-relaxed text-slate">
              One short form helps us understand what you need. You can select more than one program —
              we&apos;ll follow up with the next steps for each.
            </p>
          </div>
          <div className="flex-[1_1_240px] flex flex-col gap-3">
            <Link href="/apply" className="btn-primary text-base py-4">
              Find my path
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
