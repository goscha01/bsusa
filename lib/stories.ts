/**
 * Published stories — frontend types + manifest loader.
 *
 * Manifest is generated at prebuild time by
 * `scripts/fetch-stories-build.mjs`. Cold builds without AWS get an
 * empty manifest; the /stories page renders the explanatory empty
 * state rather than a fabricated fallback (spec §7).
 */

export interface StoryI18n {
  displayTitle?: string;
  displayBody?: string;
  displayAttribution?: string;
}

export interface Story {
  id: string;
  opportunitySlug: string | null;
  featured: boolean;
  featuredOrder: number;
  publishedAt: string;
  hasPhoto: boolean;
  photoUrl: string;
  i18n: Partial<Record<'en' | 'ru' | 'es', StoryI18n>>;
}

interface LiveManifest {
  items: Story[];
}

let _cache: LiveManifest | null = null;
function loadManifest(): LiveManifest {
  if (_cache) return _cache;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    _cache = require('./.generated/stories-live.json') as LiveManifest;
  } catch {
    _cache = { items: [] };
  }
  return _cache;
}

export function listStories(): Story[] {
  return loadManifest().items || [];
}

export function listFeaturedStories(limit = 3): Story[] {
  return listStories()
    .filter((s) => s.featured)
    .sort((a, b) => a.featuredOrder - b.featuredOrder)
    .slice(0, limit);
}

export function listStoriesForOpportunity(slug: string): Story[] {
  return listStories().filter((s) => s.opportunitySlug === slug);
}

export function describeStory(s: Story, locale: 'en' | 'ru' | 'es'): StoryI18n {
  return (
    s.i18n[locale] ||
    s.i18n.en || {
      displayTitle: '',
      displayBody: '',
      displayAttribution: '',
    }
  );
}
