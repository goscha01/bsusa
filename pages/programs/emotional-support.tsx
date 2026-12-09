import React from 'react';
import { HeartHandshake, Users, LifeBuoy, AlertCircle } from 'lucide-react';
import ProgramLayout from '../../components/ProgramLayout';

export default function EmotionalWellbeing() {
  return (
    <ProgramLayout
      slug="emotional-support"
      category="Personal Integration"
      title="Emotional Well-being"
      description="Peer support groups, one-on-one mentoring, and connections to licensed professionals for immigrants adjusting to life in a new country. Confidential and free."
      icon={HeartHandshake}
      whoItIsFor={
        <>
          <p>
            Adults who are navigating the emotional side of resettlement: cultural adjustment, social
            isolation, homesickness, family separation, worries about work or documents, and the slow
            weight of starting over. Peer support groups and one-on-one mentoring from people who have
            gone through the same adjustment, in your own language where possible.
          </p>
          <p className="rounded-xl bg-accent-tint/70 border border-accent/30 p-5 text-base leading-[1.65] flex gap-3 items-start">
            <AlertCircle className="w-5 h-5 mt-0.5 text-red shrink-0" aria-hidden="true" />
            <span>
              <strong className="text-navy">This is not a clinical service.</strong> BSUSA offers peer
              support and general information. We are not a substitute for professional mental health
              care. When clinical support is appropriate, we help connect participants with licensed
              providers in the community. <strong>If you are in crisis, call or text 988 (Suicide &amp;
              Crisis Lifeline), text HOME to 741741 (Crisis Text Line), or call 911 in an emergency.</strong>
            </span>
          </p>
        </>
      }
      listTitle="What we offer"
      items={[
        {
          label: 'Peer support groups:',
          text: 'small, confidential groups facilitated by trained volunteers who have lived through the same adjustment, held in English, Russian, Spanish and other languages as volunteers are available.',
        },
        {
          label: 'One-on-one peer mentoring:',
          text: 'a regular conversation with someone who has been where you are — not a therapist, but someone who listens, knows the local resources, and can help you work through what comes next.',
        },
        {
          label: 'Cultural adjustment information:',
          text: 'what is normal to feel in the first year, what helps and what does not, and how to tell the difference between adjustment and something that needs professional help.',
        },
        {
          label: 'Referrals to licensed professionals:',
          text: 'when peer support is not enough, we connect participants with independent licensed mental health providers who offer low-cost, sliding-scale, or no-cost services. Referrals are only made with your explicit permission.',
        },
      ]}
      featuresTitle="How it runs"
      features={[
        {
          icon: Users,
          title: 'Small peer groups',
          text: 'Confidential groups of 4–8 people, facilitated by a trained peer. Each group keeps what is said inside the group.',
        },
        {
          icon: HeartHandshake,
          title: 'One-on-one',
          text: 'A regular conversation with a trained peer mentor — in person, by phone, or over video, in the language that is easiest for you.',
        },
        {
          icon: LifeBuoy,
          title: 'Connection to care',
          text: 'With your consent, a warm introduction to an independent licensed professional when that is the right next step.',
        },
      ]}
      cost={{
        headline: 'Free.',
        text: 'Peer support is always free. Any referral to a licensed provider is to an independent professional — BSUSA does not charge fees or receive commissions for referrals.',
      }}
      availabilityNote={
        <>
          <strong>Currently accepting waitlist applications.</strong> Peer-support coordinator capacity is
          limited; we are matching new participants as trained peer supporters become available. For
          urgent needs, please use the crisis resources above.
        </>
      }
      volunteerCta={{ label: 'Train as a peer supporter', href: '/volunteer' }}
      cta={{
        title: 'Request support (waitlist)',
        text: "A short, confidential form connects you to a coordinator when one is available. We don't ask about diagnoses or clinical history in this form.",
        label: 'Join the waitlist',
      }}
    />
  );
}
