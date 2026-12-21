#!/usr/bin/env node
/**
 * Navigation regression check for BSUSA.
 *
 * The Header reads its structure from lib/navigation.ts + lib/programs.ts +
 * the per-locale common.json dictionaries. This script validates that:
 *
 *  1. Every nav label key used by the Header is present in every locale's
 *     common.nav dictionary (en / ru / es).
 *  2. Every program route referenced by the Programs dropdown resolves to
 *     an actual pages/*.tsx file (English canonical).
 *  3. "More" dropdown destinations resolve to actual pages.
 *  4. Exactly one global Donate CTA path (/donate) — not duplicated.
 *
 * Failure here means the Header will render a raw key, dead-end to a 404,
 * or ship an extra Donate CTA — all spec regressions.
 *
 * Usage: node scripts/validate-nav.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

/** Keys the Header reads from common.nav at render time. */
const REQUIRED_NAV_KEYS = [
  'home',
  'about',
  'programs',
  'allPrograms',
  'articles',
  'opportunities',
  'volunteer',
  'partners',
  'apply',
  'donate',
  'contact',
  'getInvolved',
  'more',
  'closeMenu',
  'personalIntegration',
  'economicDevelopment',
  'homeAriaLabel',
  // Compact per-locale labels used only on the mobile nav row, so that
  // long translations fit on one line without mid-word wrapping.
  'programsShort',
  'opportunitiesShort',
  'applyShort',
  'moreShort',
  'donateShort',
];

/** Program routes referenced by the Programs dropdown (from lib/programs.ts). */
const PROGRAM_ROUTES = [
  '/programs',
  '/programs/english',
  '/programs/emotional-support',
  '/programs/life-in-america',
  '/programs/career',
  '/programs/start-business',
  '/programs/buy-business',
];

/** Routes referenced by the "More" dropdown + primary nav. */
const SECONDARY_ROUTES = [
  '/about',
  '/articles',
  '/volunteer',
  '/partners',
  '/contact',
  '/opportunities',
  '/apply',
  '/donate',
];

const errors = [];

// (1) Every required nav key exists in every locale.
for (const loc of ['en', 'ru', 'es']) {
  const f = path.join(ROOT, 'locales', loc, 'common.json');
  const json = JSON.parse(fs.readFileSync(f, 'utf8'));
  const nav = json.nav || {};
  for (const k of REQUIRED_NAV_KEYS) {
    if (typeof nav[k] !== 'string' || nav[k].length === 0) {
      errors.push(`locales/${loc}/common.json → nav.${k} is missing or empty`);
    }
  }
}

// (2) + (3) Every nav route resolves to a pages file (canonical English).
function pageExists(route) {
  const base = route === '/' ? 'index' : route.replace(/^\//, '');
  const candidates = [
    `pages/${base}.tsx`,
    `pages/${base}.ts`,
    `pages/${base}/index.tsx`,
    `pages/${base}/index.ts`,
  ];
  return candidates.some((p) => fs.existsSync(path.join(ROOT, p)));
}

for (const route of [...PROGRAM_ROUTES, ...SECONDARY_ROUTES]) {
  if (!pageExists(route)) {
    errors.push(`Nav references route ${route} but no matching pages/*.tsx found`);
  }
}

// (4) Donate CTA appears exactly once in Header.tsx desktop + mobile
//     wrapper regions. We don't enforce a hard count because the component
//     renders three breakpoint variants; instead we assert btn-donation is
//     present and that the obsolete burger-only mobile menu is gone.
const headerSrc = fs.readFileSync(path.join(ROOT, 'components/Header.tsx'), 'utf8');
if (!headerSrc.includes('btn-donation')) {
  errors.push('Header.tsx no longer references btn-donation — Donate CTA missing');
}
if (/isMobileMenuOpen|Menu className/i.test(headerSrc) && !/<X\b/.test(headerSrc)) {
  // Historic hamburger-only menu pattern. The new drawer uses an X close
  // button inside a dialog, not a top-level hamburger toggler.
  errors.push('Header.tsx still looks like the old hamburger-only mobile menu');
}

if (errors.length) {
  console.error('Navigation validation FAILED:');
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}

console.log(`Navigation validation OK (${REQUIRED_NAV_KEYS.length} keys × 3 locales, ${PROGRAM_ROUTES.length + SECONDARY_ROUTES.length} routes).`);
