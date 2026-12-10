import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import PageHero from '../components/PageHero';
import EmailCopy from '../components/EmailCopy';

const EFFECTIVE_DATE = 'December 9, 2026';

export default function PrivacyPolicy() {
  return (
    <>
      <Head>
        <title>Privacy Policy — Better Start USA Foundation, Inc.</title>
        <meta
          name="description"
          content="How Better Start USA Foundation collects, uses, protects, and shares information from donors, participants, volunteers, and visitors."
        />
      </Head>

      <PageHero
        eyebrow="Legal"
        title="Privacy Policy"
        intro={`Effective ${EFFECTIVE_DATE}. This policy describes what personal information Better Start USA Foundation, Inc. collects, how we use it, and the choices you have.`}
      />

      <section>
        <div className="container-page py-[72px] max-w-[820px] article-body">
          <h2>Who we are</h2>
          <p>
            Better Start USA Foundation, Inc. ("<strong>BSUSA</strong>", "we", "us", "our") is
            a 501(c)(3) tax-exempt public charity incorporated in Florida (EIN 43-2597508).
            Our principal office is 2501 S Ocean Dr Apt 1104, Hollywood, FL 33019. You can
            reach us at <EmailCopy email="info@betterstartusa.org" contactHref="/contact?topic=privacy" />.
          </p>

          <h2>What this policy covers</h2>
          <p>
            This Privacy Policy applies to information we collect through www.betterstartusa.org,
            our donation forms, program sign-up forms, email correspondence, and any related
            activities. It does not cover third-party sites you reach through links we publish.
          </p>

          <h2>Information we collect</h2>
          <p>We collect only what we need to run our programs and acknowledge your gifts.</p>
          <ul>
            <li>
              <strong>Donation information.</strong> When you donate, our payment processor
              (Stripe) collects your name, email, billing address, and payment details. BSUSA
              receives a record of the amount, date, and donor name/email — we never see or
              store your full card number.
            </li>
            <li>
              <strong>Program applications (<Link href="/apply">/apply</Link>).</strong> When you
              apply for a BSUSA program, we collect your name, email, optional phone, country
              (and optional state/city), preferred language, English proficiency, preferred
              contact method, which programs you selected, and the answers you provide to that
              program&apos;s short set of questions. The Emotional Well-being questions
              deliberately do NOT collect diagnoses or clinical history. The Buy a Business
              questions use optional bracketed ranges for capital — not precise dollar figures.
              Applications are stored in a private BSUSA database (Amazon DynamoDB,
              us-east-1) with point-in-time backup.
            </li>
            <li>
              <strong>Volunteer and partner inquiries (<Link href="/volunteer">/volunteer</Link>,{' '}
              <Link href="/partners">/partners</Link>).</strong> We collect your name,
              organization (for partners), email, optional phone, and the free-text details you
              provide about your background, services, and availability. Stored in the same
              private BSUSA database.
            </li>
            <li>
              <strong>Communications.</strong> If you email us or submit a form, we keep the
              message and your contact details to respond.
            </li>
            <li>
              <strong>Technical metadata.</strong> For every form submission we store a one-way
              hash of the submitter&apos;s IP address (never the raw IP) and the user-agent
              string, solely for abuse investigation. Hashes cannot be reversed to recover an IP.
            </li>
            <li>
              <strong>Website analytics.</strong> We use Google Tag Manager and Google
              Analytics to understand how people find and use the site (pages viewed, source
              of visit, approximate location, device type). <strong>We do not send names,
              emails, phone numbers, selected programs, assessment answers, financial details,
              or any immigration-related information to analytics platforms.</strong> We do not
              use advertising-tracking cookies.
            </li>
          </ul>

          <h2>How we use your information</h2>
          <ul>
            <li>Process donations and issue tax receipts.</li>
            <li>Send donor acknowledgments and, if you opt in, occasional program updates.</li>
            <li>Operate and improve our programs and website.</li>
            <li>Comply with legal obligations (IRS Form 990, Florida charitable solicitation reporting, audit).</li>
          </ul>

          <h2>Who we share it with</h2>
          <p>
            We do not sell, rent, or trade donor or participant information. We share
            information only with:
          </p>
          <ul>
            <li>
              <strong>Payment processor.</strong> Stripe, Inc. processes donations.
              Stripe&apos;s privacy policy applies to the payment data it collects:{' '}
              <a href="https://stripe.com/privacy" target="_blank" rel="noopener noreferrer">
                stripe.com/privacy
              </a>
              .
            </li>
            <li>
              <strong>Email + website infrastructure.</strong> Google Workspace for email
              hosting; Amazon Web Services for website hosting (including DynamoDB for form
              submissions and Simple Email Service for staff notifications); Google (Tag
              Manager and Analytics) for anonymous site statistics.
            </li>
            <li>
              <strong>Independent professionals, with your specific consent.</strong> When a
              BSUSA program would benefit from referral to an independent professional (for
              example an immigration attorney, mental-health provider, business broker, or
              financial advisor), we ask you first and only share the specific details needed
              for that referral. We never receive commissions from any referral.
            </li>
            <li>
              <strong>Legal + compliance.</strong> If required by law, subpoena, or in
              response to a genuine security incident.
            </li>
            <li>
              <strong>Not with anyone else</strong> — including other nonprofits, political
              campaigns, or advertising networks.
            </li>
          </ul>

          <h2>How long we keep it</h2>
          <p>
            Donation records are retained for at least seven (7) years to comply with IRS
            record-keeping rules. Program participation records are retained as long as the
            program relationship is active plus seven years, or shorter if you request
            deletion as described below. Website analytics are retained in anonymized
            aggregate form.
          </p>

          <h2>Your choices and rights</h2>
          <p>Regardless of where you live, you can:</p>
          <ul>
            <li>Ask us what information we have about you.</li>
            <li>Ask us to correct or delete it, subject to legal retention requirements.</li>
            <li>Unsubscribe from program emails using the link in any email we send you.</li>
          </ul>
          <p>
            <strong>California residents (CCPA/CPRA):</strong> you have the additional right
            to know categories of personal information collected, to request deletion, and
            to opt out of any sale of personal information — which, again, we do not do.
          </p>
          <p>
            <strong>European Economic Area / United Kingdom residents (GDPR):</strong> our
            lawful bases for processing are your consent (where you provide it) and our
            legitimate interests in running a charitable organization. You may object to
            processing, request access, correction, erasure, or portability.
          </p>
          <p>
            To exercise any of these rights, write to{' '}
            <EmailCopy email="info@betterstartusa.org" contactHref="/contact?topic=privacy" />. We will
            respond within 30 days.
          </p>

          <h2>Children</h2>
          <p>
            Our programs and website are not directed to children under 13. We do not
            knowingly collect personal information from children under 13. If you believe
            we have, please contact us and we will delete it.
          </p>

          <h2>Security</h2>
          <p>
            We use HTTPS/TLS everywhere, store sensitive records in encrypted storage, and
            limit access to the small number of staff and volunteers who need it. Payment
            data is handled by Stripe, a PCI Level 1 certified service provider — BSUSA
            does not see or store full payment card numbers at any point.
          </p>

          <h2>Cookies and similar technologies</h2>
          <p>
            We use essential cookies and the Google Tag Manager / Google Analytics cookies
            to understand site usage. We do not use advertising cookies. You can block
            cookies in your browser settings; the donation form may require session cookies
            to function.
          </p>

          <h2>International visitors</h2>
          <p>
            Our website and services are operated from the United States. If you visit from
            outside the US, your information will be transferred to and processed in the US.
          </p>

          <h2>Changes to this policy</h2>
          <p>
            We may update this policy from time to time. The effective date above will
            reflect the current version. Material changes will be highlighted on this page.
          </p>

          <h2>Contact</h2>
          <p>
            Questions, concerns, or requests related to this policy:{' '}
            <EmailCopy email="info@betterstartusa.org" contactHref="/contact?topic=privacy" />. Or
            write to: Better Start USA Foundation, Inc., 2501 S Ocean Dr Apt 1104, Hollywood,
            FL 33019.
          </p>

          <p className="text-[13px] text-slate mt-10">
            See also our <Link href="/terms">Terms of Service</Link> and our{' '}
            <Link href="/about#non-discrimination">Non-discrimination Policy</Link>.
          </p>
        </div>
      </section>
    </>
  );
}
