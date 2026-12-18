#!/usr/bin/env node
/**
 * Generate public/sitemap.xml with hreflang alternates for en, ru, es.
 * Runs before `next build` via package.json's prebuild script.
 *
 * Opportunity slugs are read directly from `lib/opportunities.ts` so that
 * draft/archived opportunities (filtered out by `listBakedOpportunitySlugs`)
 * are automatically omitted. This matches `getStaticPaths` in
 * `pages/opportunities/[slug].tsx` — the two must agree so we never
 * advertise a URL in the sitemap that 404s at the edge.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');

const ORIGIN = 'https://www.betterstartusa.org';
const LOCALES = ['en', 'ru', 'es'];

/**
 * Minimal replica of the filter logic in `lib/opportunities.ts`. Kept in
 * sync by convention: any status change to the registry (adding
 * open/limited/waitlist/closed/expired) continues to be included; only
 * `draft` and `archived` are excluded.
 *
 * Why not import the TS module directly: this is a plain Node ESM script
 * invoked pre-build; it must not depend on the TS toolchain. Reading the
 * TS source as text and parsing the slugs with a regex is the simplest
 * zero-dependency option and matches the "scripts stay runnable without
 * tsc" convention used elsewhere (see `scripts/analytics-core.mjs`).
 */
function loadOpportunitySlugs() {
  const src = fs.readFileSync(path.join(ROOT, 'lib', 'opportunities.ts'), 'utf8');
  const entries = [];
  const re = /slug:\s*'([a-z0-9-]+)'[\s\S]*?status:\s*'([a-z_]+)'/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    entries.push({ slug: m[1], status: m[2] });
  }
  return entries
    .filter((e) => e.status !== 'draft' && e.status !== 'archived')
    .map((e) => e.slug);
}

const OPPORTUNITY_SLUGS = loadOpportunitySlugs();

// Canonical path list — the set of indexable pages per locale. Form-success,
// legacy-redirect, and donate-cancel pages are intentionally omitted (noindex).
const PATHS = [
  '/',
  '/about',
  '/articles',
  '/articles/how-newcomer-orientation-works',
  '/articles/how-career-pathways-works',
  '/articles/how-hands-on-trade-training-works',
  '/articles/how-small-business-support-works',
  '/programs',
  '/programs/english',
  '/programs/emotional-support',
  '/programs/life-in-america',
  '/programs/career',
  '/programs/start-business',
  '/programs/buy-business',
  '/apply',
  '/contact',
  '/volunteer',
  '/partners',
  '/opportunities',
  ...OPPORTUNITY_SLUGS.map((slug) => `/opportunities/${slug}`),
  '/ways-to-help',
  '/donate',
  '/privacy',
  '/terms',
];

function toLocalePath(pathname, locale) {
  const base = pathname === '/' ? '/' : pathname;
  if (locale === 'en') return base;
  if (base === '/') return `/${locale}`;
  return `/${locale}${base}`;
}

function withTrailingSlash(p) {
  if (p === '') return '/';
  return p.endsWith('/') ? p : `${p}/`;
}

function urlFor(pathname, locale) {
  return `${ORIGIN}${withTrailingSlash(toLocalePath(pathname, locale))}`;
}

const today = new Date().toISOString().slice(0, 10);

const urls = [];
for (const p of PATHS) {
  for (const loc of LOCALES) {
    const links = LOCALES.map(
      (alt) => `    <xhtml:link rel="alternate" hreflang="${alt}" href="${urlFor(p, alt)}"/>`,
    ).join('\n');
    const xDefault = `    <xhtml:link rel="alternate" hreflang="x-default" href="${urlFor(p, 'en')}"/>`;
    urls.push(
      `  <url>\n    <loc>${urlFor(p, loc)}</loc>\n    <lastmod>${today}</lastmod>\n${links}\n${xDefault}\n  </url>`,
    );
  }
}

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`;

fs.mkdirSync(PUBLIC, { recursive: true });
fs.writeFileSync(path.join(PUBLIC, 'sitemap.xml'), xml, 'utf8');

// robots.txt — re-written only if missing or if it would change
const robotsPath = path.join(PUBLIC, 'robots.txt');
const robotsBody = `User-agent: *
Allow: /

Sitemap: ${ORIGIN}/sitemap.xml
`;
let needsRobots = true;
try {
  needsRobots = fs.readFileSync(robotsPath, 'utf8') !== robotsBody;
} catch {
  needsRobots = true;
}
if (needsRobots) fs.writeFileSync(robotsPath, robotsBody, 'utf8');

console.log(`Wrote sitemap.xml with ${urls.length} URLs across ${LOCALES.length} locales.`);
