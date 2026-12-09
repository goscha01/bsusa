import React from 'react';
import Link from 'next/link';
import { Building2, Users, Scale, Briefcase } from 'lucide-react';
import ProgramLayout from '../../components/ProgramLayout';

export default function BuyABusiness() {
  return (
    <ProgramLayout
      slug="buy-business"
      category="Economic Development"
      title="Buy a Business"
      description="Business acquisition education: buyer-readiness assessment, ownership models, how to work with independent business brokers, and general E-2 investor-visa educational information."
      icon={Building2}
      whoItIsFor={
        <>
          <p>
            Adults considering the purchase of an existing business in the United States — either as their
            main occupation, as a long-term investment, or as part of a lawful immigration pathway. Prior
            ownership experience is helpful but not required; many first-time buyers find the right fit by
            combining real-world operating experience with the right business model.
          </p>
          <p>
            BSUSA provides <strong>education and neutral referrals</strong>. We do not broker transactions,
            receive commissions, or guarantee outcomes. All legal, financial, and tax decisions are
            yours, made with independent licensed professionals.
          </p>
        </>
      }
      listTitle="What we help with"
      items={[
        {
          label: 'Buyer-readiness assessment:',
          text: 'a clear picture of your available capital, experience, the time you can commit, and which ownership model fits — before you start looking at listings.',
        },
        {
          label: 'Ownership model education:',
          text: 'what owner-operated, owner-managed, management-supported, and strategic ownership actually look like week to week, and which fits your goals and resources.',
        },
        {
          label: 'Industry and location considerations:',
          text: 'what makes an industry a reasonable fit for a first-time buyer, and how geography affects price, staffing, and operations.',
        },
        {
          label: 'Working with independent brokers:',
          text: 'how business brokers charge, what to expect in due diligence, and how to recognize a listing that is priced to sell versus one that will sit for a year.',
        },
        {
          label: 'Legal and financial referrals:',
          text: 'introductions to independent attorneys, accountants, and lenders. Referrals are neutral — we do not receive commissions, and you choose who to work with.',
        },
        {
          label: 'E-2 investor visa education:',
          text: 'general information about how the E-2 visa works for business acquisition. We do not determine eligibility or provide legal advice; a licensed immigration attorney is essential for any visa decision.',
        },
      ]}
      extra={
        <div className="flex flex-col gap-5">
          <h2 className="text-[32px] font-extrabold tracking-tight text-navy">Indicative business categories</h2>
          <p className="text-[17px] leading-[1.7]">
            These price ranges are a <strong>rough indication</strong> of what each ownership model
            typically looks like in the US small-business market. Actual prices vary by industry, region,
            cash flow, and seller terms. Acquisition budget and ownership preference are two independent
            decisions — a buyer with $300K may prefer a $150K owner-operated business, or vice versa.
          </p>
          <ul className="flex flex-col gap-3.5">
            <li className="flex gap-4 items-start bg-mist rounded-[14px] px-6 py-[22px]">
              <span className="text-2xl font-extrabold text-red shrink-0">$100K–$300K</span>
              <p className="text-base leading-[1.65]">
                <strong className="text-navy">Owner-operated.</strong> The owner actively performs most of
                the operational work day to day.
              </p>
            </li>
            <li className="flex gap-4 items-start bg-mist rounded-[14px] px-6 py-[22px]">
              <span className="text-2xl font-extrabold text-red shrink-0">$300K–$500K</span>
              <p className="text-base leading-[1.65]">
                <strong className="text-navy">Owner-managed.</strong> The owner manages a small team of
                employees, customers, finances, and operations.
              </p>
            </li>
            <li className="flex gap-4 items-start bg-mist rounded-[14px] px-6 py-[22px]">
              <span className="text-2xl font-extrabold text-red shrink-0">$500K–$1M</span>
              <p className="text-base leading-[1.65]">
                <strong className="text-navy">Management-supported.</strong> The business has established
                employees and potentially existing management; the owner focuses on direction.
              </p>
            </li>
            <li className="flex gap-4 items-start bg-mist rounded-[14px] px-6 py-[22px]">
              <span className="text-2xl font-extrabold text-red shrink-0">$1M+</span>
              <p className="text-base leading-[1.65]">
                <strong className="text-navy">Strategic ownership.</strong> The owner focuses primarily on
                strategy, growth, and management oversight, with a full operating team in place.
              </p>
            </li>
          </ul>

          <div className="mt-2 rounded-xl border border-line bg-white p-6">
            <h3 className="text-[22px] font-extrabold text-navy mb-2">E-2 investor visa — educational note</h3>
            <p className="text-base leading-[1.65] text-slate">
              The E-2 visa is a nonimmigrant treaty-investor visa available to nationals of countries that
              have a qualifying treaty with the United States. There is <strong>no fixed statutory minimum
              investment amount</strong>; the investment must be &quot;substantial&quot; relative to the
              total cost of the enterprise. BSUSA offers general information only. We do not determine
              eligibility, prepare applications, or guarantee any immigration outcome.{' '}
              <Link href="/apply/?program=buy-business" className="font-bold text-navy underline decoration-red underline-offset-4">
                Request a consultation
              </Link>{' '}
              to be connected to an independent immigration attorney.
            </p>
          </div>
        </div>
      }
      featuresTitle="Our role"
      features={[
        {
          icon: Users,
          title: 'Educational, not transactional',
          text: 'We teach, we assess readiness, and we make neutral referrals. We never receive commissions on transactions.',
        },
        {
          icon: Scale,
          title: 'Independent professionals',
          text: 'Legal, tax, immigration, and brokerage services are provided by independent licensed professionals you choose and contract with directly.',
        },
        {
          icon: Briefcase,
          title: 'Your decision',
          text: 'We help you think it through. The decision to buy any particular business is always yours.',
        },
      ]}
      cost={{
        headline: 'Free education.',
        text: 'Readiness assessment, education, and professional referrals are free. Costs of attorneys, brokers, due diligence and the business itself are paid by the buyer.',
      }}
      cta={{
        title: 'Request a Business Acquisition Consultation',
        text: 'A short form helps us understand what you are looking for. We will follow up to arrange an initial educational conversation.',
        label: 'Request consultation',
      }}
    />
  );
}
