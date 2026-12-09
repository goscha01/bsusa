export type ProgramCategory = 'personal_integration' | 'economic_development';
export type ProgramAvailability = 'active' | 'accepting' | 'limited' | 'waitlist' | 'coming_soon';

export interface ProgramEntry {
  slug: string;
  href: string;
  label: string;
  category: ProgramCategory;
  categoryLabel: string;
  availability: ProgramAvailability;
}

export const programs: ProgramEntry[] = [
  {
    slug: 'english',
    href: '/programs/english',
    label: 'English Language Learning',
    category: 'personal_integration',
    categoryLabel: 'Personal Integration',
    availability: 'waitlist',
  },
  {
    slug: 'emotional-support',
    href: '/programs/emotional-support',
    label: 'Emotional Well-being',
    category: 'personal_integration',
    categoryLabel: 'Personal Integration',
    availability: 'waitlist',
  },
  {
    slug: 'life-in-america',
    href: '/programs/life-in-america',
    label: 'Life in America',
    category: 'personal_integration',
    categoryLabel: 'Personal Integration',
    availability: 'accepting',
  },
  {
    slug: 'career',
    href: '/programs/career',
    label: 'Career Development',
    category: 'economic_development',
    categoryLabel: 'Economic Development',
    availability: 'accepting',
  },
  {
    slug: 'start-business',
    href: '/programs/start-business',
    label: 'Start a Business',
    category: 'economic_development',
    categoryLabel: 'Economic Development',
    availability: 'accepting',
  },
  {
    slug: 'buy-business',
    href: '/programs/buy-business',
    label: 'Buy a Business',
    category: 'economic_development',
    categoryLabel: 'Economic Development',
    availability: 'accepting',
  },
];

export const personalIntegrationPrograms = programs.filter(
  (p) => p.category === 'personal_integration'
);

export const economicDevelopmentPrograms = programs.filter(
  (p) => p.category === 'economic_development'
);

export function getProgramBySlug(slug: string): ProgramEntry | undefined {
  return programs.find((p) => p.slug === slug);
}

export function availabilityLabel(a: ProgramAvailability): string {
  switch (a) {
    case 'active': return 'Active';
    case 'accepting': return 'Accepting applications';
    case 'limited': return 'Limited availability';
    case 'waitlist': return 'Waitlist only';
    case 'coming_soon': return 'Coming soon';
  }
}
