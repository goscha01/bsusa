import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import PageHero from '../../components/PageHero';

export default function DonateCancel() {
  return (
    <>
      <Head>
        <title>Donation cancelled — Better Start USA Foundation, Inc.</title>
        <meta name="robots" content="noindex" />
      </Head>

      <PageHero
        eyebrow="Donation cancelled"
        title="No charge was made"
        intro="You left checkout before completing the donation. No card was charged. You can start again any time."
      />

      <section>
        <div className="container-page py-[72px] max-w-[760px] flex flex-col gap-4">
          <p className="text-[17px] leading-[1.7]">
            If something went wrong, email{' '}
            <a href="mailto:donations@betterstartusa.org?subject=Donation issue" className="underline font-semibold text-navy">
              donations@betterstartusa.org
            </a>{' '}
            and we&apos;ll help.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="/donate" className="btn-primary">Try again</Link>
            <Link href="/" className="btn-outline">Back to the homepage</Link>
          </div>
        </div>
      </section>
    </>
  );
}
