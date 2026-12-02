import React, { useEffect } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Heart, Mail } from 'lucide-react';
import PageHero from '../../components/PageHero';
import { trackDonationCompleted } from '../../lib/analytics';

export default function DonateSuccess() {
  const router = useRouter();

  useEffect(() => {
    if (!router.isReady) return;
    const sid = typeof router.query.session_id === 'string' ? router.query.session_id : undefined;
    trackDonationCompleted({ sessionId: sid });
  }, [router.isReady, router.query.session_id]);

  return (
    <>
      <Head>
        <title>Thank you for your gift — Better Start USA Foundation, Inc.</title>
        <meta name="robots" content="noindex" />
        <meta
          name="description"
          content="Your donation to Better Start USA Foundation has been received. 501(c)(3), EIN 43-2597508. Receipt sent via email."
        />
      </Head>

      <PageHero
        eyebrow="Thank you"
        title="Your gift was received"
        intro="Your donation funds workshops, bus passes, translation of diplomas, and filing fees that help newcomers get started."
      />

      <section>
        <div className="container-page py-[72px] max-w-[760px] flex flex-col gap-5">
          <div className="flex items-center gap-3.5">
            <span className="w-[52px] h-[52px] rounded-full bg-accent-tint flex items-center justify-center">
              <Heart className="w-[26px] h-[26px] text-red" aria-hidden="true" />
            </span>
            <h2 className="text-3xl md:text-[34px] font-extrabold tracking-[-0.02em] text-navy">
              You should see a receipt in your inbox soon.
            </h2>
          </div>
          <p className="text-[17px] leading-[1.7]">
            Better Start USA Foundation, Inc. is recognized by the IRS as a tax-exempt public
            charity under Section 501(c)(3) of the Internal Revenue Code (classification
            170(b)(1)(A)(vi)). Contributions are deductible under IRC §170. Please keep this
            receipt for your tax records. For monthly donations, you can manage or cancel your
            gift any time via the link in your receipt email, or email{' '}
            <a href="mailto:info@bsusa.org?subject=Monthly donation" className="underline font-semibold text-navy">
              info@bsusa.org
            </a>
            .
          </p>
          <div className="flex flex-wrap gap-3 pt-3">
            <Link href="/" className="btn-primary">Back to the homepage</Link>
            <Link href="/ways-to-help#volunteer" className="btn-outline">Volunteer with us</Link>
            <a href="mailto:info@bsusa.org" className="btn-outline">
              <Mail className="w-4 h-4" aria-hidden="true" />
              Questions? Email us
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
