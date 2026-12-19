/**
 * Verified impact metrics — frontend types + manifest loader.
 *
 * Mirrors the stories/partners pattern: build-time snapshot in
 * lib/.generated/impact-live.json. Public rendering reads from this
 * snapshot — no runtime API call.
 */

export interface ComputedMetrics {
  applicationsReceived: number;
  uniqueFamiliesSupported: number;
  referralsMade: number;
  placementsConfirmed: number;
  completedAssistance: number;
  activeOpportunities: number;
  activePartners: number;
}

export interface ManualMetricI18n {
  label?: string;
  context?: string;
}

export interface ManualMetric {
  slug: string;
  value: number | string | null;
  unit: string;
  source: string;
  reportingPeriodStart: string | null;
  reportingPeriodEnd: string | null;
  verifiedAt: string | null;
  displayOrder: number;
  i18n: Partial<Record<'en' | 'ru' | 'es', ManualMetricI18n>>;
}

export interface ImpactSnapshot {
  computed: ComputedMetrics | null;
  manual: ManualMetric[];
  computedAt: string;
}

let _cache: ImpactSnapshot | null = null;
function load(): ImpactSnapshot {
  if (_cache) return _cache;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    _cache = require('./.generated/impact-live.json') as ImpactSnapshot;
  } catch {
    _cache = { computed: null, manual: [], computedAt: '' };
  }
  return _cache;
}

export function getImpactSnapshot(): ImpactSnapshot {
  return load();
}

export function describeManual(m: ManualMetric, locale: 'en' | 'ru' | 'es'): ManualMetricI18n {
  return m.i18n[locale] || m.i18n.en || { label: m.slug, context: '' };
}
