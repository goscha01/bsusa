import React from 'react';
import { Store, FileText, Calculator, Rocket } from 'lucide-react';
import ProgramLayout from '../../components/ProgramLayout';

export default function StartABusiness() {
  return (
    <ProgramLayout
      slug="start-business"
      category="Economic Development"
      title="Start a Business"
      description="Entrepreneurship education: choosing a business model, writing a plan, registering and licensing, setting rates, basic bookkeeping, and mentorship from people who have done it."
      icon={Store}
      whoItIsFor={
        <>
          <p>
            Participants who are considering self-employment — often someone who has finished a trade
            workshop and wants to take on their first paying jobs on their own, or someone who was running
            their own business in their home country and now has to figure out how it works here.
          </p>
          <p>
            People at any stage are welcome: from <em>&ldquo;I think I want to try this&rdquo;</em> to{' '}
            <em>&ldquo;I have my first customer tomorrow and don&apos;t know what to charge.&rdquo;</em>
          </p>
        </>
      }
      listTitle="What we help with"
      items={[
        {
          label: 'Choosing a business model:',
          text: 'what kind of business fits your skills, capital and schedule — service, product, online, local — before you commit to a particular path.',
        },
        {
          label: 'Business planning:',
          text: 'a short, useful plan (not a 40-page document) that covers what you will sell, who will buy it, what it will cost to run, and how you will know if it is working.',
        },
        {
          label: 'Registering a business:',
          text: 'what kind of entity makes sense for a one-person operation (sole proprietor, LLC), how to register it with the state, how to get an EIN, and what the fees are.',
        },
        {
          label: 'Licensing and insurance:',
          text: "which trades require a license in this state, how to get one, what insurance is required (and what liability coverage is a good idea even when it isn't required), and how to find an affordable policy.",
        },
        {
          label: 'Setting rates and basic bookkeeping:',
          text: 'an hourly rate or job price that actually covers materials, taxes, gas, insurance and a living wage; and the basic records needed to file taxes correctly at year-end.',
        },
        {
          label: 'Mentorship:',
          text: 'a regular conversation with a volunteer small-business owner who has done it, not read about it.',
        },
      ]}
      extra={
        <div className="flex flex-col gap-3.5">
          <h2 className="text-[32px] font-extrabold tracking-tight text-navy">How we work with you</h2>
          <p className="text-[17px] leading-[1.7]">
            A first session is a careful look at where you are now and what the next three steps are.
            Follow-ups work through those steps with you, together. We don&apos;t take a share of the
            business and we don&apos;t sell anything — the people helping are volunteer small business
            owners, accountants and mentors who want to see new businesses succeed.
          </p>
          <p className="text-[17px] leading-[1.7]">
            If you are interested in the <strong>E-2 investor visa</strong> as part of your business plan,
            we offer general educational information and will refer you to an independent immigration
            attorney — BSUSA does not provide legal advice or determine visa eligibility.
          </p>
        </div>
      }
      featuresTitle="What to expect"
      features={[
        {
          icon: FileText,
          title: 'Paperwork, done once',
          text: 'Registration, licensing and insurance set up correctly from the start — not fixed up after a problem.',
        },
        {
          icon: Calculator,
          title: 'Numbers that work',
          text: 'Rates and bookkeeping that leave the business owner with a real income at the end of the month, not an exhausted guess.',
        },
        {
          icon: Rocket,
          title: 'Your business, yours',
          text: 'We help you set it up. You own it. No fees, no equity, no hidden strings.',
        },
      ]}
      cost={{
        headline: 'Nothing from us.',
        text: "State registration fees and insurance premiums are paid by the business owner — we'll show you exactly what to expect before you commit.",
      }}
      cta={{
        title: 'Request a first session',
        text: "Tell us what you're thinking about starting and we'll set up a first meeting with a business advisor.",
        label: 'Apply for Start a Business',
      }}
    />
  );
}
