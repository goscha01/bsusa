import React from 'react';
import { Briefcase, Compass, FileCheck, Hammer, ShieldCheck, HardHat } from 'lucide-react';
import ProgramLayout from '../../components/ProgramLayout';

export default function CareerDevelopment() {
  return (
    <ProgramLayout
      slug="career"
      category="Economic Development"
      title="Career Development"
      description="Employment readiness: resume preparation, interview training, professional skills development, foreign-credential guidance, hands-on trade training, and introductions to employers and training providers."
      icon={Briefcase}
      whoItIsFor={
        <>
          <p>
            Newcomers with work experience from their home country — teacher, nurse, engineer, mechanic,
            accountant, driver, electrician, cook, anything — trying to figure out what that experience is
            worth here and what it would take to use it in the United States. Also for people with no
            formal work history who are looking for a first job and need help choosing where to start, and
            for anyone who wants to learn a trade the way it is actually practiced here.
          </p>
        </>
      }
      listTitle="What a session covers"
      items={[
        {
          label: 'Skills and experience assessment:',
          text: 'a careful look at what a person already knows how to do, what certificates and documents they have, and what parts of that are directly usable here.',
        },
        {
          label: 'Resume and interview preparation:',
          text: 'a US-format resume that highlights what employers care about, mock interviews, and how to answer common questions about experience, gaps, and relocation.',
        },
        {
          label: 'Realistic career directions:',
          text: 'what jobs match that profile in the local market right now, which ones pay enough to live on, and the shortest distance between where the person is today and a first paycheck.',
        },
        {
          label: 'Foreign credential evaluation:',
          text: 'how an overseas diploma or professional license can be reviewed by a US evaluation service, which jobs will accept it, and what additional steps (an exam, a US internship, additional coursework) may be needed.',
        },
        {
          label: 'Training provider referrals:',
          text: 'which community colleges, apprenticeship programs, or short courses lead to the chosen direction, which ones are free or low cost, and how to apply.',
        },
        {
          label: 'Hands-on trade training:',
          text: 'workshops in accessible trades — cleaning, handyman and small repair work, painting and drywall, landscaping and seasonal yard work, light moving and delivery — taught by experienced volunteer practitioners with a focus on safety and professional standards.',
        },
        {
          label: 'Employer introductions:',
          text: 'warm introductions to employers in our network who hire from this program and who understand what it takes to onboard someone new to the country.',
        },
      ]}
      extra={
        <div className="flex flex-col gap-3.5">
          <h2 className="text-[32px] font-extrabold tracking-tight text-navy">How a trade workshop runs</h2>
          <p className="text-[17px] leading-[1.7]">
            Each trade workshop is a small group taught by someone who has done the work professionally
            for years. The format is mostly hands-on: tools in your hands, a real job in front of you, and
            the trainer stopping to show the right technique the moment it comes up. Personal protective
            equipment, correct tool use, and ladder, electrical and chemical safety are built into every
            workshop.
          </p>
          <p className="text-[17px] leading-[1.7]">
            Workshops are held at partner sites — a volunteer&apos;s shop, a church hall, or an office
            borrowed for the day — depending on what the day requires.
          </p>
        </div>
      }
      featuresTitle="What to expect"
      features={[
        {
          icon: Compass,
          title: 'One advisor',
          text: 'You work with the same person across sessions, so nothing has to be re-explained.',
        },
        {
          icon: FileCheck,
          title: 'Written plan',
          text: 'Each person leaves with a concrete plan: next step, who to contact, what to prepare, when to check back.',
        },
        {
          icon: Briefcase,
          title: 'Follow-through',
          text: 'Follow-up sessions help work the plan over the following weeks — not a single consultation and done.',
        },
        {
          icon: HardHat,
          title: 'Experienced trainers',
          text: 'Trade workshops are led by volunteer practitioners who have earned a living in the trade for years.',
        },
        {
          icon: ShieldCheck,
          title: 'Safety first',
          text: 'Personal protective equipment, safe tool use, and chemical, electrical and ladder safety are built into every workshop.',
        },
        {
          icon: Hammer,
          title: 'Professional standards',
          text: 'How to show up, how to leave a job site, how to talk to a customer: the parts that decide whether someone calls you back.',
        },
      ]}
      cost={{ headline: 'Nothing.', text: 'Career advising and trade workshop materials are provided at no cost to participants.' }}
      cta={{
        title: 'Request an advisor',
        text: "Tell us a little about your background and what you're looking for and we'll match you with an advisor for a first session.",
        label: 'Apply for Career Development',
      }}
    />
  );
}
