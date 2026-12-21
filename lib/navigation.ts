import {
  personalIntegrationPrograms,
  economicDevelopmentPrograms,
  type ProgramEntry,
} from './programs';
import type { Dictionary } from './i18n/dictionaries';

/**
 * Centralized navigation schema. One source of truth across desktop, tablet,
 * and mobile — the Header renders different subsets of this config at
 * different breakpoints, but there is no per-breakpoint duplicated nav list.
 *
 * Keep route strings in sync with pages/ and the sitemap generator; label
 * strings are resolved from the dictionary at render time (see `labelOf`).
 */

export type NavLabelKey =
  | 'home'
  | 'programs'
  | 'opportunities'
  | 'about'
  | 'getInvolved'
  | 'apply'
  | 'volunteer'
  | 'partners'
  | 'articles'
  | 'contact'
  | 'donate'
  | 'more'
  | 'allPrograms'
  | 'personalIntegration'
  | 'economicDevelopment';

export interface NavLink {
  kind: 'link';
  key: NavLabelKey;
  href: string;
  /** True for /path — match on exact; false for prefix match. */
  exact?: boolean;
}

export interface ProgramsDropdown {
  kind: 'programs';
  /** The two-column Programs panel shows personal/economic groups. */
  personal: ProgramEntry[];
  economic: ProgramEntry[];
  /** Footer "All programs" link under the two columns. */
  all: { href: string };
}

export interface LinkDropdown {
  kind: 'dropdown';
  key: NavLabelKey;
  items: NavLink[];
}

export type NavNode = NavLink | ProgramsDropdown | LinkDropdown;

/** Programs dropdown (same on every breakpoint). */
export const programsDropdown: ProgramsDropdown = {
  kind: 'programs',
  personal: personalIntegrationPrograms,
  economic: economicDevelopmentPrograms,
  all: { href: '/programs' },
};

/** "Get involved" dropdown — Volunteer + Partners. */
export const getInvolvedDropdown: LinkDropdown = {
  kind: 'dropdown',
  key: 'getInvolved',
  items: [
    { kind: 'link', key: 'volunteer', href: '/volunteer' },
    { kind: 'link', key: 'partners', href: '/partners' },
  ],
};

/** "More" dropdown — mobile surface for secondary destinations. */
export const moreDropdown: LinkDropdown = {
  kind: 'dropdown',
  key: 'more',
  items: [
    { kind: 'link', key: 'about', href: '/about', exact: false },
    { kind: 'link', key: 'articles', href: '/articles', exact: false },
    { kind: 'link', key: 'volunteer', href: '/volunteer' },
    { kind: 'link', key: 'partners', href: '/partners' },
    { kind: 'link', key: 'contact', href: '/contact' },
  ],
};

/** Main destinations shown on desktop + tablet primary nav. */
export const primaryNav: NavNode[] = [
  programsDropdown,
  { kind: 'link', key: 'opportunities', href: '/opportunities' },
  { kind: 'link', key: 'about', href: '/about' },
  getInvolvedDropdown,
  { kind: 'link', key: 'apply', href: '/apply' },
];

/** Resolve a nav label from the common.nav dictionary (safe for added keys). */
export function navLabel(dict: Dictionary, key: NavLabelKey): string {
  const n = dict.common.nav as unknown as Record<string, string>;
  return n[key] ?? key;
}

/**
 * Case-insensitive active-state helper.
 * `basePath` must be the English-equivalent path (see `stripLocaleFromPath`).
 */
export function isLinkActive(link: NavLink, basePath: string): boolean {
  if (link.exact) return basePath === link.href;
  if (link.href === '/') return basePath === '/';
  return basePath === link.href || basePath.startsWith(link.href + '/');
}
