/**
 * Partners + Community Resources — frontend types + manifest loader.
 *
 * The manifest is generated at prebuild time by
 * `scripts/fetch-partners-build.mjs` which scans `bsusa-partners-prod`
 * and writes the published subset to
 * `lib/.generated/partners-live.json`. Cold builds without AWS
 * credentials get an empty manifest and the public directory simply
 * shows no entries (the inquiry form still renders).
 *
 * Why a static manifest and not a runtime fetch: the /partners page is
 * statically exported like the rest of the site. A client-side fetch
 * would delay first paint, miss scrapers, and require a public GET
 * endpoint anyway. Prebuild → S3 is simpler and faster.
 */

export interface PartnerI18n {
  shortDescription?: string;
}

export interface Partner {
  id: string;
  legalName: string;
  resourceType: 'partner' | 'resource';
  website: string;
  logoUrl: string;
  categories: string[];
  counties: string[];
  languages: string[];
  displayOrder: number;
  i18n: Partial<Record<'en' | 'ru' | 'es', PartnerI18n>>;
}

interface LiveManifest {
  items: Partner[];
}

let _cache: LiveManifest | null = null;
function loadManifest(): LiveManifest {
  if (_cache) return _cache;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    _cache = require('./.generated/partners-live.json') as LiveManifest;
  } catch {
    _cache = { items: [] };
  }
  return _cache;
}

export function listPublishedPartners(): { partners: Partner[]; resources: Partner[] } {
  const items = loadManifest().items || [];
  const sort = (a: Partner, b: Partner) =>
    (a.displayOrder - b.displayOrder) || a.legalName.localeCompare(b.legalName);
  return {
    partners: items.filter((i) => i.resourceType !== 'resource').sort(sort),
    resources: items.filter((i) => i.resourceType === 'resource').sort(sort),
  };
}

export function describePartner(p: Partner, locale: 'en' | 'ru' | 'es'): string {
  return p.i18n?.[locale]?.shortDescription || p.i18n?.en?.shortDescription || '';
}
