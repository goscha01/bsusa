import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import PageHero from '../components/PageHero';
import EmailCopy from '../components/EmailCopy';

const EFFECTIVE_DATE = 'December 3, 2026';

export default function TermsOfService() {
  return (
    <>
      <Head>
        <title>Terms of Service — Better Start USA Foundation, Inc.</title>
        <meta
          name="description"
          content="Terms that govern your use of the Better Start USA Foundation website, donation forms, and program sign-ups."
        />
      </Head>

      <PageHero
        eyebrow="Legal"
        title="Terms of Service"
        intro={`Effective ${EFFECTIVE_DATE}. By using this website or donating to Better Start USA Foundation, Inc. you agree to these terms.`}
      />

      <section>
        <div className="container-page py-[72px] max-w-[820px] article-body">
          <h2>1. Who we are</h2>
          <p>
            Better Start USA Foundation, Inc. ("<strong>BSUSA</strong>", "we", "us") is a
            Florida nonprofit corporation recognized as a 501(c)(3) tax-exempt public charity
            by the IRS (EIN 43-2597508). Our principal office is 2501 S Ocean Dr Apt 1104,
            Hollywood, FL 33019.
          </p>

          <h2>2. Acceptance of these terms</h2>
          <p>
            By accessing www.betterstartusa.org, submitting a form, donating, or otherwise
            interacting with us online, you agree to these Terms of Service and to our{' '}
            <Link href="/privacy">Privacy Policy</Link>. If you do not agree, please do not
            use the website.
          </p>

          <h2>3. Donations</h2>
          <p>
            Donations are processed by Stripe, Inc. BSUSA does not see or store full payment
            card numbers. By donating you represent that you are legally authorized to use
            the payment method you provide.
          </p>
          <p>
            <strong>Tax deductibility.</strong> BSUSA is a 501(c)(3) public charity;
            contributions are deductible under IRC §170 to the extent allowed by law.
            Stripe emails you a dated receipt for each gift; for gifts of $250 or more, that
            receipt — together with the acknowledgment language we include — satisfies the
            IRS contemporaneous written-acknowledgment requirement under IRC §170(f)(8).
            Please consult your own tax advisor.
          </p>
          <p>
            <strong>No goods or services</strong> are provided to you in exchange for your
            donation, unless we specifically note otherwise at the time of a gift.
          </p>

          <h2>4. Refund policy</h2>
          <p>
            We take donor intent seriously. If you believe a donation was made in error
            (duplicate charge, wrong amount, unauthorized use of your card) contact us at{' '}
            <EmailCopy email="donations@betterstartusa.org" contactHref="/contact?topic=refund" />{' '}
            within 60 days of the charge and we will review the request. Where a refund is
            appropriate, we will issue it through the original payment method.
          </p>
          <p>
            Recurring monthly donations may be cancelled at any time from the Stripe
            receipt email&apos;s "Manage subscription" link, or by writing to us.
            Cancellation stops future charges; past completed gifts are not automatically
            refunded.
          </p>

          <h2>5. Program participation</h2>
          <p>
            Program eligibility, availability, format, and content may change. Participation
            in a BSUSA program does not create an employment, agency, or professional
            service relationship. Any educational or informational content we provide is
            general in nature and is not professional, legal, medical, immigration, tax, or
            financial advice.
          </p>

          <h2>6. Volunteers, mentors, and partners</h2>
          <p>
            If you volunteer or serve as a mentor or partner, additional terms specific to
            your role may apply (background checks, confidentiality, code of conduct). Those
            terms will be provided to you at the time of engagement.
          </p>

          <h2>7. Acceptable use of the website</h2>
          <p>You agree not to:</p>
          <ul>
            <li>Use the website to commit fraud or impersonate another person.</li>
            <li>Attempt to disrupt, overload, or gain unauthorized access to the site or its backend systems.</li>
            <li>Scrape or harvest personal information of other users, donors, or participants.</li>
            <li>Use the site for any unlawful purpose.</li>
          </ul>

          <h2>8. Intellectual property</h2>
          <p>
            Content on www.betterstartusa.org — including the BSUSA name, logo, program materials,
            text, and graphics — is owned by BSUSA or used with permission. You may share
            and link to our pages for noncommercial purposes with attribution. For any
            other use, please contact us.
          </p>

          <h2>9. Third-party links and services</h2>
          <p>
            The site may link to third-party websites and uses third-party services (Stripe
            for payments, Google for email and analytics, Amazon Web Services for hosting).
            We are not responsible for the content, policies, or practices of third parties.
          </p>

          <h2>10. Disclaimers</h2>
          <p>
            THE SITE AND ALL CONTENT ARE PROVIDED "AS IS" AND "AS AVAILABLE," WITHOUT
            WARRANTIES OF ANY KIND, EITHER EXPRESS OR IMPLIED, INCLUDING WARRANTIES OF
            MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, OR NON-INFRINGEMENT. WE DO
            NOT WARRANT THAT THE SITE WILL BE UNINTERRUPTED, SECURE, OR ERROR-FREE.
          </p>

          <h2>11. Limitation of liability</h2>
          <p>
            TO THE FULLEST EXTENT PERMITTED BY LAW, BSUSA AND ITS DIRECTORS, OFFICERS,
            VOLUNTEERS, AND AGENTS WILL NOT BE LIABLE FOR INDIRECT, INCIDENTAL, SPECIAL,
            CONSEQUENTIAL, OR PUNITIVE DAMAGES ARISING OUT OF OR RELATING TO YOUR USE OF
            THE SITE OR PARTICIPATION IN OUR PROGRAMS. OUR TOTAL LIABILITY FOR ANY CLAIM
            RELATED TO A DONATION IS LIMITED TO THE AMOUNT OF THAT DONATION.
          </p>

          <h2>12. Indemnification</h2>
          <p>
            You agree to indemnify and hold harmless BSUSA and its directors, officers,
            volunteers, and agents from any claim or demand arising out of your breach of
            these Terms, your misuse of the site, or your violation of any law or third-party
            right.
          </p>

          <h2>13. Governing law and venue</h2>
          <p>
            These Terms are governed by the laws of the State of Florida, without regard to
            its conflict-of-laws principles. Any dispute arising out of these Terms or your
            use of the site will be brought exclusively in the state or federal courts
            located in Broward County, Florida, and you consent to personal jurisdiction
            there.
          </p>

          <h2>14. Changes to these terms</h2>
          <p>
            We may update these Terms from time to time. The effective date above will
            reflect the current version. Material changes will be announced on this page.
            Continued use of the site after a change constitutes acceptance of the updated
            Terms.
          </p>

          <h2>15. Contact</h2>
          <p>
            Questions about these Terms:{' '}
            <EmailCopy email="info@betterstartusa.org" contactHref="/contact?topic=terms" />. Or
            write to: Better Start USA Foundation, Inc., 2501 S Ocean Dr Apt 1104, Hollywood,
            FL 33019.
          </p>

          <p className="text-[13px] text-slate mt-10">
            See also our <Link href="/privacy">Privacy Policy</Link> and our{' '}
            <Link href="/about#non-discrimination">Non-discrimination Policy</Link>.
          </p>
        </div>
      </section>
    </>
  );
}
