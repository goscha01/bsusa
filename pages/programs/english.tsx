import React from 'react';
import { Languages, MessageCircle, Mic } from 'lucide-react';
import ProgramLayout from '../../components/ProgramLayout';

export default function EnglishLanguageLearning() {
  return (
    <ProgramLayout
      slug="english"
      category="Personal Integration"
      title="English Language Learning"
      description="Everyday English, professional English, conversation practice, pronunciation, and interview communication — taught by volunteer instructors in small groups and one-on-one sessions."
      icon={Languages}
      whoItIsFor={
        <p>
          Adults who want to improve their English for daily life, work, or a specific goal such as a job
          interview. Every level is welcome, from beginners who are still learning the alphabet to
          intermediate and advanced speakers who want to sound more natural or more professional. Classes
          are taught in English, with instructors who speak other languages available for new learners.
        </p>
      }
      listTitle="What you can learn"
      listStyle="cards"
      items={[
        {
          label: 'Everyday English',
          text: 'Shopping, appointments, landlords, schools, neighbors — the language of a normal week.',
        },
        {
          label: 'Professional English',
          text: 'Workplace vocabulary, emails, meetings, resumes, and the tone employers expect.',
        },
        {
          label: 'Conversation practice',
          text: 'Small conversation groups with a trained facilitator — the fastest way to gain fluency.',
        },
        {
          label: 'Pronunciation',
          text: 'Targeted work on the sounds and rhythms of American English, so people understand you the first time.',
        },
        {
          label: 'Interview communication',
          text: 'How to answer common interview questions, how to explain your experience clearly, how to handle questions you did not expect.',
        },
        {
          label: 'Volunteer-led learning',
          text: 'Native and near-native English speakers who want to help someone else get a foothold here.',
        },
      ]}
      featuresTitle="How it runs"
      features={[
        {
          icon: MessageCircle,
          title: 'Small groups',
          text: 'Group sizes small enough that every learner gets to speak — not lectures to a room.',
        },
        {
          icon: Mic,
          title: 'One-on-one',
          text: 'Individual sessions for specific goals: a job interview next week, a professional certification, a difficult conversation.',
        },
        {
          icon: Languages,
          title: 'Bilingual support',
          text: 'Instructors and volunteers who speak Russian, Spanish, and other common languages are available for early-stage learners.',
        },
      ]}
      cost={{
        headline: 'Nothing.',
        text: 'Classes and one-on-one sessions are free, run by volunteer instructors.',
      }}
      availabilityNote={
        <>
          <strong>Currently accepting waitlist applications.</strong> Instructor capacity is limited; we
          are matching new learners as volunteer teachers become available. Apply anyway — we&apos;ll be in
          touch as soon as we can.
        </>
      }
      volunteerCta={{ label: 'Teach English with us', href: '/volunteer' }}
      cta={{
        title: 'Join the waitlist',
        text: "Tell us your current level and what you want to use English for — we'll let you know as soon as a class or instructor is available.",
        label: 'Join the waitlist',
      }}
    />
  );
}
