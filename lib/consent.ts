/**
 * First-party cookie consent state + Google Consent Mode v2 bridge.
 *
 * - **State lives in localStorage only** (first-party, never transmitted).
 * - **No PII in the consent record** — only a boolean per category, a
 *   version, and a timestamp. The visitor cannot be identified from
 *   this record alone.
 * - **180-day TTL**. Expired records are treated as "no decision" and
 *   the banner re-appears. Re-asking is required by Google's defaults
 *   for Consent Mode v2 refreshes.
 * - **Advertising personalization is NEVER granted**. Even if a future
 *   bug allowed the admin to toggle it, `applyConsentState()`
 *   hard-codes `ad_personalization: 'denied'` on every gtag update.
 * - **Default state = all denied** (Basic Consent Mode). The GTM script
 *   is loaded, but no pings are sent until the visitor grants.
 *
 * This module is browser-only — all entry points short-circuit under
 * SSR to avoid `window is not defined` errors in Next.js.
 */

export const CONSENT_VERSION = 1;
export const STORAGE_KEY = 'bsusa.consent.v1';
const TTL_MS = 180 * 24 * 60 * 60 * 1000; // 180 days

export interface ConsentState {
  /** Granted if visitor opted in to analytics (GA4). */
  analytics: boolean;
  /**
   * Granted if visitor opted in to ad measurement (Ads conversion
   * tracking). ad_storage + ad_user_data move together; the spec
   * explicitly says ad_personalization never follows this.
   */
  adMeasurement: boolean;
}

interface StoredRecord {
  v: number;              // CONSENT_VERSION
  s: ConsentState;        // the state
  at: number;             // decision timestamp (ms since epoch)
}

/** Default state before the visitor has decided — everything denied. */
export const DEFAULT_STATE: ConsentState = {
  analytics: false,
  adMeasurement: false,
};

/** Convenience: granted on every category we offer. ad_personalization stays denied. */
export const ACCEPT_ALL_STATE: ConsentState = {
  analytics: true,
  adMeasurement: true,
};

export const REJECT_ALL_STATE: ConsentState = {
  analytics: false,
  adMeasurement: false,
};

/** Analytics only — no ad measurement. */
export const ANALYTICS_ONLY_STATE: ConsentState = {
  analytics: true,
  adMeasurement: false,
};

function now(): number {
  return Date.now();
}

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

/**
 * Read + parse the stored consent record. Returns null when:
 *  - SSR (no window)
 *  - no record exists
 *  - record is malformed
 *  - record version mismatches CONSENT_VERSION
 *  - record is older than TTL_MS
 */
export function loadConsent(): ConsentState | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const record = JSON.parse(raw) as StoredRecord;
    if (!record || typeof record !== 'object') return null;
    if (record.v !== CONSENT_VERSION) return null;
    if (typeof record.at !== 'number' || now() - record.at > TTL_MS) return null;
    if (!record.s || typeof record.s !== 'object') return null;
    return {
      analytics: record.s.analytics === true,
      adMeasurement: record.s.adMeasurement === true,
    };
  } catch {
    return null;
  }
}

export function saveConsent(state: ConsentState): void {
  if (!isBrowser()) return;
  try {
    const record: StoredRecord = { v: CONSENT_VERSION, s: state, at: now() };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    /* localStorage can be disabled; the banner stays visible, the
       visitor decides again next visit. Acceptable degradation. */
  }
}

export function clearConsent(): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Translate our two-knob state to Google's Consent Mode v2 signals.
 * Ad personalization is hard-wired to 'denied' per the spec — never
 * granted regardless of category flags.
 */
export function toGtagSignals(state: ConsentState): Record<string, 'granted' | 'denied'> {
  return {
    analytics_storage: state.analytics ? 'granted' : 'denied',
    ad_storage: state.adMeasurement ? 'granted' : 'denied',
    ad_user_data: state.adMeasurement ? 'granted' : 'denied',
    ad_personalization: 'denied',
  };
}

/**
 * Push a gtag consent update into the dataLayer so GTM / GA4 / Ads
 * pick it up. Uses the raw dataLayer.push form rather than requiring
 * a global `gtag()` function so this works before GTM has fully loaded
 * (dataLayer always exists — initialised in pages/_document.tsx).
 *
 * Note: using arguments-object form (not an array). Google's gtag
 * helper under the hood does exactly this — the IArguments type is
 * what the dataLayer processor expects. Casting through unknown
 * because TS doesn't model IArguments-as-dataLayer-event directly.
 */
export function applyConsentState(state: ConsentState): void {
  if (!isBrowser()) return;
  const w = window as unknown as { dataLayer?: unknown[] };
  if (!Array.isArray(w.dataLayer)) {
    w.dataLayer = [];
  }
  // Mirror the arguments shape that gtag() pushes.
  function gtagPush(..._args: unknown[]) {
    w.dataLayer!.push(arguments);
  }
  gtagPush('consent', 'update', toGtagSignals(state));
}

/**
 * Basic Consent Mode: the GTM container is NOT loaded on first paint.
 * This function lazily injects the official gtm.js loader on demand —
 * called from the CookieConsent component whenever the visitor has
 * granted at least one optional category. Idempotent: multiple calls
 * do nothing after the first successful injection.
 *
 * The GTM container id is written to `window.__bsusa_gtm_id` by
 * pages/_document.tsx at build time so the public bundle doesn't need
 * to re-read the env var at runtime.
 */
export function loadGtmIfConsented(state: ConsentState): void {
  if (!isBrowser()) return;
  const anyGranted = state.analytics || state.adMeasurement;
  if (!anyGranted) return;
  const w = window as unknown as {
    __bsusa_gtm_id?: string;
    __bsusa_gtm_loaded?: boolean;
    dataLayer?: unknown[];
  };
  if (w.__bsusa_gtm_loaded) return;
  const id = w.__bsusa_gtm_id;
  if (!id) return; // sensitive route / GTM unconfigured — nothing to load
  w.__bsusa_gtm_loaded = true;
  // Push the gtm.js start event that the container expects, then
  // inject the loader. Mirrors the inline bootstrap Google documents.
  if (!Array.isArray(w.dataLayer)) w.dataLayer = [];
  w.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`;
  const first = document.getElementsByTagName('script')[0];
  first?.parentNode?.insertBefore(s, first);
}

/**
 * Remove Google-set first-party cookies (`_ga*`, `_gcl*`, `_gid`,
 * `_gat*`) after consent is withdrawn. Covers both apex and any
 * explicit subdomain scoping Google may have used. Best-effort — if
 * `document.cookie` can't delete something (cross-site or HttpOnly),
 * the resident GA4 collector stops sending within the current tab
 * anyway because `gtag('consent','update')` was already applied above.
 */
export function clearGoogleCookies(): void {
  if (!isBrowser()) return;
  const patterns = /^(_ga|_gid|_gat|_gcl_|_gcl_au|_gcl_dc|_gcl_aw)/;
  const cookies = document.cookie.split(';');
  const host = window.location.hostname;
  // Try common parent-domain forms. Example: www.betterstartusa.org →
  // delete on www..., .www..., betterstartusa.org, .betterstartusa.org
  const domains = new Set<string>([host, `.${host}`]);
  const parts = host.split('.');
  if (parts.length > 1) {
    const parent = parts.slice(-2).join('.');
    domains.add(parent);
    domains.add(`.${parent}`);
  }
  for (const raw of cookies) {
    const eq = raw.indexOf('=');
    const name = (eq < 0 ? raw : raw.slice(0, eq)).trim();
    if (!patterns.test(name)) continue;
    domains.forEach((domain) => {
      // Overwrite with an expired date on every plausible scope.
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=${domain}`;
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
    });
  }
}
