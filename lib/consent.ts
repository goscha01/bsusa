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
 * Classify a dataLayer entry. Consent commands (`gtag('consent',…)`)
 * and the gtm bootstrap events are REQUIRED for Consent Mode to
 * function — they must survive the pre-consent purge below. Everything
 * else (application events pushed by lib/analytics.ts emitters, custom
 * page_view events, etc.) is dropped so GTM does NOT replay pre-consent
 * interactions when it finally loads.
 *
 * Google's gtag() pushes IArguments objects whose [0] is the command
 * name. Our emitters push plain objects with `event: '…'`. The two
 * shapes are easy to tell apart.
 */
function isGtmBootstrapOrConsent(entry: unknown): boolean {
  if (!entry) return false;
  if (Array.isArray(entry) || typeof (entry as { length?: unknown }).length === 'number') {
    // IArguments or Array — first element is the gtag command.
    const first = (entry as { [k: number]: unknown })[0];
    if (first === 'consent' || first === 'config' || first === 'set' || first === 'js') return true;
  }
  if (typeof entry === 'object') {
    const ev = (entry as { event?: unknown; 'gtm.start'?: unknown }).event;
    if ((entry as { 'gtm.start'?: unknown })['gtm.start'] !== undefined) return true;
    if (typeof ev === 'string' && /^gtm\./.test(ev)) return true;
  }
  return false;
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
 *
 * Replay protection (acceptance §4): before pushing the gtm.js start
 * event that wakes the container, we PRUNE the dataLayer of any
 * application-level events pushed before consent was granted. Only
 * Consent Mode commands + the gtm bootstrap frames survive. This
 * prevents GTM from retroactively firing GA4 page_view (or any other
 * tag's event) for interactions that happened before the visitor said
 * yes.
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
  // Prune pre-consent application events (keep only Consent Mode +
  // gtm bootstrap frames). GTM will still see the consent defaults
  // and updates it needs to initialise correctly.
  if (Array.isArray(w.dataLayer)) {
    const kept = w.dataLayer.filter(isGtmBootstrapOrConsent);
    w.dataLayer.length = 0;
    for (const e of kept) w.dataLayer.push(e);
  } else {
    w.dataLayer = [];
  }
  // Push the gtm.js start event that the container expects, then
  // inject the loader. Mirrors the inline bootstrap Google documents.
  w.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`;
  const first = document.getElementsByTagName('script')[0];
  first?.parentNode?.insertBefore(s, first);
}

/**
 * Google first-party cookies, grouped by consent category. Only the
 * *first-party* cookies Google sets from our own origin can be deleted
 * client-side — third-party cookies (.doubleclick.net, .google.com)
 * remain the browser's / Google's responsibility and are unaffected by
 * `document.cookie` writes from www.betterstartusa.org.
 *
 * ANALYTICS group (gated on analytics_storage):
 *   _ga                   GA4 Client ID (2 years)
 *   _ga_<STREAM_ID>       GA4 per-stream session state (2 years) — e.g. _ga_D16Z54PBKJ
 *   _gid                  GA Universal session (24h, legacy)
 *   _gat                  GA Universal throttling (1 min, legacy)
 *   _gat_<property>       GA Universal per-property throttling (legacy)
 *   _ga_<measurement>     GA4 session (same stream id)
 *
 * ADS group (gated on ad_storage / ad_user_data):
 *   _gcl_au               Google Ads conversion linker (90d) — core attribution cookie
 *   _gcl_aw               Google Ads aw-linker
 *   _gcl_dc               Google Ads DoubleClick linker
 *   _gcl_gb / _gcl_gf     Ads cross-domain/form tracking
 *   _gcl_ha               Ads HTTPS attribution
 *   _gac_<property>       Google Ads campaign context (90d)
 *   FPAU / FPLC / FPGSID  First-party Ads SGTM cookies (if server tagging ever added)
 */
const ANALYTICS_COOKIE_PATTERNS: RegExp[] = [
  /^_ga$/,
  /^_ga_[A-Z0-9]+$/,
  /^_gid$/,
  /^_gat$/,
  /^_gat_.+$/,
];

const ADS_COOKIE_PATTERNS: RegExp[] = [
  /^_gcl_au$/,
  /^_gcl_aw$/,
  /^_gcl_dc$/,
  /^_gcl_gb$/,
  /^_gcl_gf$/,
  /^_gcl_ha$/,
  /^_gac_.+$/,
  /^FPAU$/,
  /^FPLC$/,
  /^FPGSID$/,
];

function expireCookie(name: string): void {
  if (!isBrowser()) return;
  const host = window.location.hostname;
  // Enumerate every plausible domain form Google might have used.
  // Google's gtag.js typically sets on the eTLD+1 with a leading dot,
  // so `.betterstartusa.org` is the most important variant; we also
  // cover the current host (both with/without dot) in case of custom
  // GA configuration.
  const domains = new Set<string>([host, `.${host}`]);
  const parts = host.split('.');
  if (parts.length > 1) {
    const parent = parts.slice(-2).join('.');
    domains.add(parent);
    domains.add(`.${parent}`);
  }
  const past = 'Thu, 01 Jan 1970 00:00:00 GMT';
  // Delete on path=/ for every domain + no-domain (default of
  // document.cookie which uses the current host automatically).
  domains.forEach((domain) => {
    document.cookie = `${name}=; expires=${past}; path=/; domain=${domain}`;
    document.cookie = `${name}=; expires=${past}; path=/; domain=${domain}; SameSite=Lax`;
    document.cookie = `${name}=; expires=${past}; path=/; domain=${domain}; secure; SameSite=None`;
  });
  document.cookie = `${name}=; expires=${past}; path=/`;
}

/**
 * Remove Google first-party cookies that correspond to the categories
 * specified in `categories`. Called when a previously-granted category
 * is withdrawn. The current behavior:
 *
 *   • withdraw analytics  → clears _ga, _ga_*, _gid, _gat*
 *   • withdraw ad measurement → clears _gcl_*, _gac_*, FPAU/FPLC/FPGSID
 *
 * Preserves cookies belonging to categories that are still granted.
 * Example: analytics kept but ad measurement withdrawn → _ga survives,
 * _gcl_au is removed.
 *
 * Best-effort: cookies the browser won't let us delete (cross-site,
 * HttpOnly, SameSite=Strict mismatches) are not cleared, but subsequent
 * tracking requests are still blocked by `gtag('consent','update')`
 * which goes out before this function.
 */
export function clearGoogleCookies(
  categories: { analytics: boolean; adMeasurement: boolean } = { analytics: true, adMeasurement: true },
): string[] {
  if (!isBrowser()) return [];
  const cookies = document.cookie.split(';');
  const toDelete: string[] = [];
  for (const raw of cookies) {
    const eq = raw.indexOf('=');
    const name = (eq < 0 ? raw : raw.slice(0, eq)).trim();
    if (!name) continue;
    const isAnalytics = ANALYTICS_COOKIE_PATTERNS.some((re) => re.test(name));
    const isAds = ADS_COOKIE_PATTERNS.some((re) => re.test(name));
    if (categories.analytics && isAnalytics) toDelete.push(name);
    else if (categories.adMeasurement && isAds) toDelete.push(name);
  }
  for (const name of toDelete) expireCookie(name);
  return toDelete;
}
