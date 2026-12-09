import React from 'react';
import { Compass, Users, MapPin } from 'lucide-react';
import ProgramLayout from '../../components/ProgramLayout';

export default function LifeInAmerica() {
  return (
    <ProgramLayout
      slug="life-in-america"
      category="Personal Integration"
      title="Life in America"
      description="Workshops, mentoring, and peer support that help newcomers understand how everyday life works in the United States: community resources, immigration and legal information, banking and credit, financial literacy, and practical next steps."
      icon={Compass}
      whoItIsFor={
        <p>
          Adults who arrived in the United States recently and are still figuring out how things work day
          to day. No prior English level or education is required to join. People who arrived under refugee
          resettlement, asylum, humanitarian parole, family reunification, or any other immigration
          pathway are all welcome.
        </p>
      }
      listTitle="What we cover"
      items={[
        {
          label: 'Community integration:',
          text: 'how American workplaces operate, how to raise a problem with a supervisor, how to enroll children in school, how to use public transportation and ridesharing.',
        },
        {
          label: 'Immigration and legal resources:',
          text: 'where to find reputable, low-cost or free legal aid, how to recognize notario fraud, and when a situation truly requires a licensed immigration attorney rather than general information.',
        },
        {
          label: 'Banking and credit:',
          text: 'how to open a bank account, how credit scores work in the United States, how to build credit safely, and how to avoid predatory lenders and check-cashing fees.',
        },
        {
          label: 'Financial literacy:',
          text: 'budgeting, taxes, pay stubs, what to do when money is short, how health insurance and medical bills work, and how to plan for the year ahead.',
        },
        {
          label: 'Practical next steps:',
          text: 'picking the first thing to work on this month — a document, a job search, a medical appointment, a conversation with a landlord — and getting it done with help from a mentor.',
        },
      ]}
      featuresTitle="How it runs"
      featuresIntro="A mix of three formats, chosen based on what a participant needs:"
      features={[
        {
          icon: Users,
          title: 'Workshops',
          text: "Small group sessions on one topic at a time, with time for questions and the specifics of each person's situation.",
        },
        {
          icon: MapPin,
          title: 'Peer groups',
          text: "People who arrived earlier share what worked, what didn't, and where to go when something goes wrong.",
        },
        {
          icon: Compass,
          title: 'Mentoring',
          text: 'One-on-one time with a volunteer who has lived here longer and can walk through a specific problem together.',
        },
      ]}
      cost={{
        headline: 'Nothing.',
        text: 'The program is funded by donations and run with the help of volunteer mentors.',
      }}
      cta={{
        title: 'Join a session',
        text: "Tell us what you're working on and we'll let you know when the next workshop or group is starting in your area.",
        label: 'Apply for Life in America',
      }}
    />
  );
}
