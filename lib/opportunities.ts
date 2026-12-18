/**
 * Community opportunity shared types + the registry of known opportunities.
 *
 * Mirrors the pattern in `lib/programs.ts`: structural / non-translatable
 * metadata lives here, translated content lives in
 * `locales/<loc>/opportunities.json`. The slug is the authoritative stable
 * id and it matches the DynamoDB `pk` (`OPP#<slug>`) once the backend ships
 * in PR-B.
 *
 * Phase of the rollout this file represents:
 *   - PR-A (this file): all content lives here (and in the locale JSONs)
 *     because the backend doesn't exist yet. Status is `coming_soon`; the
 *     detail page does NOT render an application form.
 *   - PR-B: the backend ships; this file remains as the authoritative
 *     structural catalog that `scripts/generate-sitemap.mjs` and
 *     `getStaticPaths` read at build time.
 *   - PR-C: `status`, `confirmedPlacements`, `remainingAvailability`,
 *     `lastAvailabilityUpdate` are hydrated client-side from the public
 *     API. The fields on this file for SwimRight become the static
 *     fallback shown while the fetch is in-flight.
 *
 * Fields that must stay shared across all three languages:
 *   slug, status, countiesServed, languagesAvailable, cost, capacityType,
 *   capacityMin, capacityMax, serviceStart, serviceEnd, provider website,
 *   featuredImage.
 *
 * Fields that are localized live in `locales/<loc>/opportunities.json`:
 *   title, summary, detailedDescription, eligibility, applicationInstructions,
 *   providerDisplayName (same string in en/es; Cyrillic transliteration
 *   acceptable for ru but the legal English name is also shown — see spec
 *   §11 "Legal/statutory strings").
 */

export type OpportunityStatus =
  | 'draft'
  | 'coming_soon'
  | 'open'
  | 'limited'
  | 'waitlist'
  | 'closed'
  | 'expired'
  | 'archived';

export type OpportunityCapacityType =
  | 'fixed'
  | 'estimated'
  | 'unlimited'
  | 'unknown';

export type OpportunityCategory =
  | 'swimming'
  | 'education'
  | 'legal'
  | 'housing'
  | 'employment'
  | 'wellness'
  | 'other';

export interface OpportunityEntry {
  /** Stable slug (also used as part of the URL and as the DynamoDB pk suffix). */
  slug: string;
  /** Status surfaced to the public catalog and detail page. */
  status: OpportunityStatus;
  /** Programmatic category (not user-visible label — labels come from the dictionary). */
  category: OpportunityCategory;
  /** ID of the collaborating provider; matches the partner `id` in PR-E. */
  providerId: string;
  /** Provider website (non-translatable, legal entity URL). */
  providerWebsite: string;
  /** Service location. Verbatim string per spec §6; not translated. */
  serviceLocation: string;
  /**
   * Eligible counties (lowercase, hyphen-separated FL county slugs).
   * Empty array means no county restriction — intentional for SwimRight
   * (spec §6 "do not invent eligibility restrictions").
   */
  countiesServed: string[];
  /** ISO 639-1 codes of languages the provider can serve the applicant in. */
  languagesAvailable: string[];
  /**
   * Programmatic cost descriptor. Human-readable copy belongs in the
   * localized dictionary.
   */
  cost: 'free' | 'free_during_grant' | 'sliding_scale' | 'fee_based';
  capacityType: OpportunityCapacityType;
  /** Lower bound of estimated available placements. Null means "unknown". */
  capacityMin: number | null;
  /** Upper bound of estimated available placements. Null means "unknown". */
  capacityMax: number | null;
  /** ISO date (YYYY-MM-DD) the service can begin. Null = ongoing / unknown. */
  serviceStart: string | null;
  /**
   * ISO date (YYYY-MM-DD) after which the service availability is not
   * guaranteed. For grant-funded opportunities this is the last day of the
   * funding window. `null` means ongoing.
   */
  serviceEnd: string | null;
  /**
   * Public-asset path (served from S3 via CloudFront) for the Open Graph
   * card image. Optional — the detail page falls back to the general
   * BSUSA logo lockup card if absent.
   */
  featuredImage?: string;
}

/**
 * Registry of opportunities shown in the public catalog.
 *
 * PR-A seeds this with SwimRight only; status `coming_soon` so the detail
 * page renders no application form. PR-C flips the status to `open` in
 * DynamoDB and the frontend reads it live.
 */
export const opportunities: OpportunityEntry[] = [
  {
    slug: 'adaptive-swimming',
    status: 'coming_soon',
    category: 'swimming',
    providerId: 'swimright-academy-miami',
    providerWebsite: 'https://swimrightmarjcc.org/',
    serviceLocation: '18900 NE 25th Ave, North Miami Beach, FL 33180',
    countiesServed: [], // No county restriction — accept any eligible family.
    languagesAvailable: ['en', 'ru', 'es'],
    cost: 'free_during_grant',
    capacityType: 'estimated',
    capacityMin: 2,
    capacityMax: 3,
    serviceStart: '2026-12-01',
    serviceEnd: '2027-01-31',
  },
];

export function getOpportunityBySlug(
  slug: string,
): OpportunityEntry | undefined {
  return listAllOpportunities().find((o) => o.slug === slug);
}

/**
 * Slugs that should be baked into the static export via `getStaticPaths`.
 *
 * MERGED from two sources (deduplicated by slug):
 *   1. The static registry above — ships with the codebase so a cold
 *      build without AWS access still produces a working site (local
 *      dev + PR previews).
 *   2. `lib/.generated/opportunities-live.json` written by
 *      `scripts/fetch-opportunities-build.mjs` at prebuild time. That
 *      script scans `bsusa-opportunities-prod` for every row and emits
 *      a full record per slug (structural META + {en, ru, es} i18n)
 *      with status NOT IN (draft, archived). Opportunities admin-
 *      created through the UI land here, so the next deploy bakes
 *      their detail HTML without any code commit. Status transitions
 *      (draft → coming_soon → open → ... → archived) are picked up on
 *      each rebuild via `fetch-opportunities-build.mjs` dropping
 *      archived slugs from the manifest, which causes `aws s3 sync
 *      --delete` in the deploy workflow to prune the corresponding
 *      HTML keys from S3.
 *
 * Draft and archived opportunities are excluded (per spec §4.2 +
 * amendment §6) so direct URL hits return 404 rather than leaking
 * content. Expired and closed opportunities stay in the catalog —
 * their detail page renders with the status clearly displayed and
 * applications disabled.
 */
export function listBakedOpportunitySlugs(): string[] {
  return listAllOpportunities().map((o) => o.slug);
}

export interface OpportunityItemI18n {
  title: string;
  summary: string;
  providerDisplayName: string;
  funderDisplayName?: string;
  detailedDescription: string;
  eligibility: string;
  whatToExpect?: string;
  costNote: string;
  capacityNote?: string;
  windowNote?: string;
  languageSupportNote?: string;
  providerContactNote?: string;
  metaTitle?: string;
  metaDescription?: string;
  ogDescription?: string;
}

interface LiveManifestItem {
  slug: string;
  status: string;
  category?: string;
  providerId?: string;
  providerWebsite?: string;
  serviceLocation?: string;
  countiesServed?: string[];
  languagesAvailable?: string[];
  cost?: string;
  capacityType?: string;
  capacityMin?: number | null;
  capacityMax?: number | null;
  serviceStart?: string | null;
  serviceEnd?: string | null;
  updatedAt?: string;
  i18n?: Partial<Record<'en' | 'ru' | 'es', OpportunityItemI18n>>;
}

interface LiveManifest {
  items: LiveManifestItem[];
}

let _liveManifestCache: LiveManifest | null = null;
function loadLiveManifest(): LiveManifest {
  if (_liveManifestCache) return _liveManifestCache;
  try {
    // Dynamic require so a missing manifest (first dev run before
    // prebuild) doesn't crash the module load. Next bundles the JSON
    // into the server build if present; absent, we fall back to empty.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    _liveManifestCache = require('./.generated/opportunities-live.json') as LiveManifest;
  } catch {
    _liveManifestCache = { items: [] };
  }
  return _liveManifestCache;
}

function liveToEntry(it: LiveManifestItem): OpportunityEntry {
  return {
    slug: it.slug,
    status: (it.status as OpportunityStatus) || 'coming_soon',
    category: (it.category as OpportunityCategory) || 'other',
    providerId: it.providerId || '',
    providerWebsite: it.providerWebsite || '',
    serviceLocation: it.serviceLocation || '',
    countiesServed: it.countiesServed || [],
    languagesAvailable: it.languagesAvailable || [],
    cost: (it.cost as OpportunityEntry['cost']) || 'free',
    capacityType: (it.capacityType as OpportunityCapacityType) || 'unknown',
    capacityMin: it.capacityMin ?? null,
    capacityMax: it.capacityMax ?? null,
    serviceStart: it.serviceStart ?? null,
    serviceEnd: it.serviceEnd ?? null,
  };
}

/**
 * Merged view: static registry + live manifest, deduped by slug.
 *
 * LIVE wins when a slug exists in both — the admin UI must be able to
 * change status / dates / capacity for SwimRight without a code PR.
 * The static registry is a seed used only when the slug is absent
 * from the live manifest (cold builds without AWS credentials, local
 * dev before the prebuild DDB fetch has run). Note: i18n content
 * resolution still prefers the locale JSON dictionary (see
 * `resolveOpportunityI18n` below) — this precedence applies only to
 * the structural `OpportunityEntry` fields (status, dates, capacity,
 * provider, etc.), which the admin UI is authoritative for.
 *
 * Draft/archived are filtered at both sources.
 */
function listAllOpportunities(): OpportunityEntry[] {
  const seen = new Set<string>();
  const out: OpportunityEntry[] = [];
  for (const it of loadLiveManifest().items) {
    if (it.status === 'draft' || it.status === 'archived') continue;
    seen.add(it.slug);
    out.push(liveToEntry(it));
  }
  for (const o of opportunities) {
    if (seen.has(o.slug)) continue;
    if (o.status === 'draft' || o.status === 'archived') continue;
    out.push(o);
  }
  return out;
}

/**
 * Opportunities visible in the public index listing. Same filter as the
 * baked set — the only reason the two lists exist separately is to make
 * future additions (e.g. "hide expired from index but still bake for
 * SEO continuity") a single-line change.
 */
export function listIndexedOpportunities(): OpportunityEntry[] {
  return listAllOpportunities();
}

/**
 * Localized content for an opportunity card / detail body.
 *
 * Resolution order:
 *   1. The locale JSON dictionary entry (`dict.opportunities.items[slug]`)
 *      — SwimRight's canonical content lives here; it's edited through
 *      the i18n PR flow and never through the admin UI.
 *   2. The live manifest's `i18n[locale]` payload — admin-created
 *      opportunities get this. If the requested locale wasn't filled
 *      in by the admin, fall through to English, then an empty record.
 *
 * Returns undefined only when the slug is completely unknown.
 */
export function resolveOpportunityI18n(
  slug: string,
  locale: 'en' | 'ru' | 'es',
  dictItems: Record<string, OpportunityItemI18n> | undefined,
): OpportunityItemI18n | undefined {
  const fromDict = dictItems?.[slug];
  if (fromDict && fromDict.title) return fromDict;
  const live = loadLiveManifest().items.find((i) => i.slug === slug);
  if (!live) return fromDict; // may be undefined
  const inLocale = live.i18n?.[locale];
  if (inLocale && inLocale.title) return inLocale;
  const inEn = live.i18n?.en;
  if (inEn && inEn.title) return inEn;
  return fromDict;
}

/**
 * Whether applications may be submitted for this opportunity.
 *
 * Status gates:
 *   - open / limited / waitlist → yes (waitlist still accepts, flagged)
 *   - draft / coming_soon / closed / expired / archived → no
 *
 * The frontend must additionally confirm live availability from the API
 * before actually enabling the submit button (amendment §10). This helper
 * is the status-only half of that check and is safe to call at build time.
 */
export function applicationsEnabledForStatus(
  status: OpportunityStatus,
): boolean {
  return status === 'open' || status === 'limited' || status === 'waitlist';
}
