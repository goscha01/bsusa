#!/usr/bin/env node
/**
 * Automated acceptance for the cookie consent + Google Consent Mode v2
 * integration. Runs against `next dev` on :3000 by default.
 *
 * Two modes, selected by the MODE env var:
 *
 *   MODE=real  (default) — Playwright hits the REAL googletagmanager.com
 *                CDN and loads the published GTM container
 *                (GTM-KDQJ6W9J). GA4 / Ads tag behaviour depends on
 *                how the container is configured by the operator.
 *                Useful for confirming the live state end-to-end.
 *
 *   MODE=mock  — intercepts every request to
 *                googletagmanager.com / google-analytics.com /
 *                googleads.g.doubleclick.net and serves a deterministic
 *                synthetic GTM container that fires one GA4 beacon
 *                gated on `analytics_storage=granted` and one Ads
 *                beacon gated on `ad_storage=granted`. This verifies
 *                OUR code is correct regardless of container config.
 *
 * Covers the 13 acceptance tests from the spec + the follow-up checks
 * from the post-review (per-destination gating, withdrawal-after-init,
 * replay protection, boundary-crossing after grant).
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const MODE = process.env.MODE || 'real';
const OUT = path.resolve('.screenshots/consent');
fs.mkdirSync(OUT, { recursive: true });

function record(label, pass, detail = '') {
  const icon = pass ? '✅' : '❌';
  console.log(`${icon} ${label}${detail ? ` — ${detail}` : ''}`);
  return pass;
}

// ────────────── mock container (deterministic) ──────────────

const MOCK_GTM_JS = `
(function(){
  // Minimal synthetic container that mirrors a realistic GTM setup:
  // one GA4 config tag (requires analytics_storage), one Ads tag
  // (requires ad_storage). Both read the current consent state from
  // the dataLayer the same way the real container does.
  function currentConsent() {
    var state = { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };
    var dl = window.dataLayer || [];
    for (var i = 0; i < dl.length; i++) {
      var e = dl[i];
      if (e && (e[0] === 'consent') && (e[1] === 'default' || e[1] === 'update') && e[2]) {
        for (var k in e[2]) state[k] = e[2][k];
      }
    }
    return state;
  }
  function fireGa4() {
    if (currentConsent().analytics_storage !== 'granted') return;
    var i = new Image();
    i.src = 'https://www.google-analytics.com/g/collect?v=2&tid=G-D16Z54PBKJ&en=page_view&dl=' + encodeURIComponent(location.href);
  }
  function fireAds() {
    if (currentConsent().ad_storage !== 'granted') return;
    var i = new Image();
    i.src = 'https://googleads.g.doubleclick.net/pagead/conversion/18608448153/?src=mock';
  }
  // Initial page_view on container load.
  fireGa4();
  fireAds();
  // Watch dataLayer for new events + consent updates. Re-fire GA4/Ads
  // on each 'page_view' event (real GTM replays queued events too).
  var dl = window.dataLayer = window.dataLayer || [];
  var seen = dl.length;
  setInterval(function() {
    for (; seen < dl.length; seen++) {
      var e = dl[seen];
      // Consent update → re-fire eligible tags (as GTM would).
      if (e && (e[0] === 'consent')) {
        fireGa4();
        fireAds();
        continue;
      }
      // Application event → re-fire GA4 on each event (simulates
      // GTM's per-event trigger). This is the "replay" vector we
      // explicitly protect against by pruning the dataLayer before
      // injecting the loader.
      if (e && typeof e === 'object' && (e.event === 'page_view' || e.event === 'apply_submitted')) {
        fireGa4();
      }
    }
  }, 100);
})();
`;

async function installMocks(page, counters) {
  await page.route(/googletagmanager\.com\/gtm\.js/, async (route) => {
    counters.gtmLoader += 1;
    return route.fulfill({ status: 200, contentType: 'application/javascript', body: MOCK_GTM_JS });
  });
  await page.route(/googletagmanager\.com\/gtag\/js/, async (route) => {
    counters.gtagLoader += 1;
    return route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
  await page.route(/google-analytics\.com\/(g\/collect|collect|r\/collect)/, async (route) => {
    counters.ga4 += 1;
    return route.fulfill({ status: 200, contentType: 'image/gif', body: '' });
  });
  await page.route(/googleads\.g\.doubleclick\.net|googleadservices\.com\/pagead/, async (route) => {
    counters.ads += 1;
    return route.fulfill({ status: 200, contentType: 'image/gif', body: '' });
  });
}

function newCounters() {
  return { gtmLoader: 0, gtagLoader: 0, ga4: 0, ads: 0 };
}

async function readConsentState(page) {
  return page.evaluate(() => {
    const dl = (window.dataLayer || []);
    const state = {};
    for (const entry of dl) {
      if (!entry || typeof entry !== 'object') continue;
      const arr = Array.from(entry);
      if (arr[0] === 'consent' && (arr[1] === 'default' || arr[1] === 'update') && arr[2]) {
        for (const [k, v] of Object.entries(arr[2])) {
          if (k.endsWith('_storage') || k.startsWith('ad_') || k.startsWith('analytics_')) {
            state[k] = v;
          }
        }
      }
    }
    return state;
  });
}

async function loadStoredConsent(page) {
  return page.evaluate(() => {
    try {
      return JSON.parse(window.localStorage.getItem('bsusa.consent.v1') || 'null');
    } catch { return null; }
  });
}

async function hasBanner(page) {
  return page.locator('[aria-label="Cookie consent"]').count().then((n) => n > 0);
}

async function pageHasGtmLoaderInDOM(page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('script[src]')).filter((s) => (s.src || '').includes('googletagmanager.com/gtm.js')).length,
  );
}

async function withPage(browser, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const counters = newCounters();
  if (MODE === 'mock') await installMocks(page, counters);
  return { ctx, page, counters };
}

async function main() {
  console.log(`\nRunning in MODE=${MODE}`);
  console.log(`BASE=${BASE}\n`);
  const results = [];
  const browser = await chromium.launch();

  // Test 1 + 12: first visit → defaults denied, no tracking requests
  {
    const { ctx, page, counters } = await withPage(browser);
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(800);
    results.push(record('1. first visit → banner visible', await hasBanner(page)));
    const state = await readConsentState(page);
    results.push(record('1. first visit → all four signals = denied', state.analytics_storage === 'denied' && state.ad_storage === 'denied' && state.ad_user_data === 'denied' && state.ad_personalization === 'denied', JSON.stringify(state)));
    results.push(record('1. first visit → no stored decision', (await loadStoredConsent(page)) === null));
    results.push(record('12. no GA4 beacon before consent', counters.ga4 === 0, `ga4=${counters.ga4}`));
    results.push(record('12. no Ads beacon before consent', counters.ads === 0, `ads=${counters.ads}`));
    results.push(record('12. no GTM loader fetched before consent', counters.gtmLoader === 0, `gtmLoader=${counters.gtmLoader}`));
    await ctx.close();
  }

  // Test 2: Accept All → GA4 granted + Ads granted + ad_personalization still denied
  {
    const { ctx, page, counters } = await withPage(browser);
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Accept All/i }).click();
    await page.waitForTimeout(1500); // GTM load + initial beacon
    const state = await readConsentState(page);
    results.push(record('2. Accept All → analytics_storage=granted', state.analytics_storage === 'granted'));
    results.push(record('2. Accept All → ad_storage=granted', state.ad_storage === 'granted'));
    results.push(record('2. Accept All → ad_user_data=granted', state.ad_user_data === 'granted'));
    results.push(record('2. Accept All → ad_personalization still DENIED', state.ad_personalization === 'denied'));
    if (MODE === 'mock') {
      results.push(record('2. Accept All → GTM loader fetched exactly once', counters.gtmLoader === 1, `gtmLoader=${counters.gtmLoader}`));
      results.push(record('2. Accept All → GA4 beacon fired', counters.ga4 >= 1, `ga4=${counters.ga4}`));
      results.push(record('2. Accept All → Ads beacon fired', counters.ads >= 1, `ads=${counters.ads}`));
    }
    results.push(record('2. Accept All → banner dismissed', !(await hasBanner(page))));
    await ctx.close();
  }

  // ────────────── §1: independent per-destination gating ──────────────

  // Analytics only → GA4 beacon allowed, Ads beacon blocked.
  {
    const { ctx, page, counters } = await withPage(browser);
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Preferences/i }).click();
    await page.waitForSelector('[role="dialog"]');
    await page.getByRole('checkbox', { name: /Analytics/i }).first().check({ force: true });
    await page.getByRole('button', { name: /Save preferences/i }).click();
    await page.waitForTimeout(1500);
    if (MODE === 'mock') {
      results.push(record('§1. Analytics only → GA4 fires', counters.ga4 >= 1, `ga4=${counters.ga4}`));
      results.push(record('§1. Analytics only → Ads BLOCKED', counters.ads === 0, `ads=${counters.ads}`));
    } else {
      const state = await readConsentState(page);
      results.push(record('§1. Analytics only → analytics_storage=granted', state.analytics_storage === 'granted'));
      results.push(record('§1. Analytics only → ad_storage=denied', state.ad_storage === 'denied'));
    }
    await ctx.close();
  }

  // Ad measurement only → Ads beacon allowed, GA4 beacon blocked.
  {
    const { ctx, page, counters } = await withPage(browser);
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Preferences/i }).click();
    await page.waitForSelector('[role="dialog"]');
    await page.getByRole('checkbox', { name: /Advertising measurement/i }).first().check({ force: true });
    await page.getByRole('button', { name: /Save preferences/i }).click();
    await page.waitForTimeout(1500);
    if (MODE === 'mock') {
      results.push(record('§1. Ad only → GA4 BLOCKED', counters.ga4 === 0, `ga4=${counters.ga4}`));
      results.push(record('§1. Ad only → Ads fires', counters.ads >= 1, `ads=${counters.ads}`));
    } else {
      const state = await readConsentState(page);
      results.push(record('§1. Ad only → analytics_storage=denied', state.analytics_storage === 'denied'));
      results.push(record('§1. Ad only → ad_storage=granted', state.ad_storage === 'granted'));
    }
    await ctx.close();
  }

  // Reject All → neither destination receives requests.
  {
    const { ctx, page, counters } = await withPage(browser);
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Reject All/i }).click();
    await page.waitForTimeout(1500);
    results.push(record('§1. Reject All → GA4 BLOCKED', counters.ga4 === 0, `ga4=${counters.ga4}`));
    results.push(record('§1. Reject All → Ads BLOCKED', counters.ads === 0, `ads=${counters.ads}`));
    results.push(record('§1. Reject All → GTM loader not fetched', counters.gtmLoader === 0, `gtmLoader=${counters.gtmLoader}`));
    await ctx.close();
  }

  // ────────────── §3: withdrawal after GTM init ──────────────
  {
    const { ctx, page, counters } = await withPage(browser);
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Accept All/i }).click();
    await page.waitForTimeout(1500);
    const preWithdraw = { ga4: counters.ga4, ads: counters.ads };
    // Withdraw via footer link WITHOUT reload.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('bsusa:open-cookie-settings')));
    await page.waitForSelector('[role="dialog"]');
    await page.getByRole('checkbox', { name: /Analytics/i }).first().uncheck({ force: true });
    await page.getByRole('checkbox', { name: /Advertising measurement/i }).first().uncheck({ force: true });
    await page.getByRole('button', { name: /Save preferences/i }).click();
    await page.waitForTimeout(1500);
    const postWithdraw = { ga4: counters.ga4, ads: counters.ads };
    // Trigger a new synthetic event — the mock would fire a GA4 beacon
    // IF consent were still granted. We expect no new beacons.
    await page.evaluate(() => (window.dataLayer = window.dataLayer || []).push({ event: 'page_view', page: '/test' }));
    await page.waitForTimeout(600);
    const afterNewEvent = { ga4: counters.ga4, ads: counters.ads };
    const state = await readConsentState(page);
    results.push(record('§3. withdrawal → analytics flipped to denied (no reload)', state.analytics_storage === 'denied'));
    results.push(record('§3. withdrawal → ad_storage flipped to denied (no reload)', state.ad_storage === 'denied'));
    if (MODE === 'mock') {
      results.push(record('§3. withdrawal → subsequent dataLayer event does NOT fire GA4', afterNewEvent.ga4 === postWithdraw.ga4, `before=${postWithdraw.ga4} after=${afterNewEvent.ga4}`));
      results.push(record('§3. withdrawal → subsequent dataLayer event does NOT fire Ads', afterNewEvent.ads === postWithdraw.ads, `before=${postWithdraw.ads} after=${afterNewEvent.ads}`));
      results.push(record('§3. at least one beacon fired BEFORE withdrawal (sanity)', preWithdraw.ga4 >= 1));
    }
    await ctx.close();
  }

  // ────────────── §4: no retroactive replay ──────────────
  // Push an application event BEFORE granting consent. GTM then loads.
  // The pre-consent event must NOT be processed by the container.
  {
    const { ctx, page, counters } = await withPage(browser);
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    // Simulate an analytics emitter pushing a page_view before consent.
    await page.evaluate(() => {
      (window.dataLayer = window.dataLayer || []).push({ event: 'page_view', page: '/pre-consent-leak' });
    });
    const dlBefore = await page.evaluate(() => (window.dataLayer || []).length);
    await page.getByRole('button', { name: /Accept All/i }).click();
    await page.waitForTimeout(1500);
    const dlAfter = await page.evaluate(() => JSON.stringify(window.dataLayer || []));
    const kept = dlAfter.includes('/pre-consent-leak');
    results.push(record('§4. pre-consent app event is PRUNED from dataLayer before GTM loads', !kept, `dlBefore=${dlBefore}, matched=${kept}`));
    if (MODE === 'mock') {
      // The mock fires GA4 on every page_view. If the pruned event
      // were processed, we'd see TWO ga4 beacons (one for the pruned
      // event, one for the fresh page_view fired at load time). We
      // expect only the fresh one.
      results.push(record('§4. GA4 beacon count reflects no replay', counters.ga4 <= 1, `ga4=${counters.ga4}`));
    }
    await ctx.close();
  }

  // ────────────── §5: cookie cleanup audit ──────────────
  {
    const { ctx, page } = await withPage(browser);
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Accept All/i }).click();
    await page.waitForTimeout(400);
    // Simulate the cookies Google sets after both categories grant.
    await page.evaluate(() => {
      const base = 'path=/; max-age=3600';
      document.cookie = `_ga=GA1.2.111.222; ${base}`;
      document.cookie = `_ga_D16Z54PBKJ=GS1.2.333.4; ${base}`;
      document.cookie = `_gid=GA1.2.555.6; ${base}`;
      document.cookie = `_gat=1; ${base}`;
      document.cookie = `_gcl_au=1.1.777.888; ${base}`;
      document.cookie = `_gcl_aw=GCL.1.aaa; ${base}`;
      document.cookie = `_gac_UA-12345=1.abc.def; ${base}`;
      document.cookie = `FPAU=1.aaa; ${base}`;
      document.cookie = `unrelated=keep; ${base}`;
    });
    const before = await page.evaluate(() => document.cookie);
    // Withdraw analytics ONLY.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('bsusa:open-cookie-settings')));
    await page.waitForSelector('[role="dialog"]');
    await page.getByRole('checkbox', { name: /Analytics/i }).first().uncheck({ force: true });
    await page.getByRole('button', { name: /Save preferences/i }).click();
    await page.waitForTimeout(400);
    const afterAnalytics = await page.evaluate(() => document.cookie);
    results.push(record('§5. analytics withdrawal removes _ga', before.includes('_ga=') && !afterAnalytics.includes('_ga=')));
    results.push(record('§5. analytics withdrawal removes _ga_D16Z54PBKJ (per-stream)', before.includes('_ga_D16Z54PBKJ=') && !afterAnalytics.includes('_ga_D16Z54PBKJ=')));
    results.push(record('§5. analytics withdrawal removes _gid', !afterAnalytics.includes('_gid=')));
    results.push(record('§5. analytics withdrawal removes _gat', !afterAnalytics.includes('_gat=')));
    results.push(record('§5. analytics withdrawal PRESERVES _gcl_au (ads still granted)', afterAnalytics.includes('_gcl_au=')));
    results.push(record('§5. analytics withdrawal PRESERVES unrelated cookie', afterAnalytics.includes('unrelated=keep')));
    // Now withdraw ads too.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('bsusa:open-cookie-settings')));
    await page.waitForSelector('[role="dialog"]');
    await page.getByRole('checkbox', { name: /Advertising measurement/i }).first().uncheck({ force: true });
    await page.getByRole('button', { name: /Save preferences/i }).click();
    await page.waitForTimeout(400);
    const afterAds = await page.evaluate(() => document.cookie);
    results.push(record('§5. ads withdrawal removes _gcl_au', !afterAds.includes('_gcl_au=')));
    results.push(record('§5. ads withdrawal removes _gcl_aw', !afterAds.includes('_gcl_aw=')));
    results.push(record('§5. ads withdrawal removes _gac_*', !afterAds.includes('_gac_')));
    results.push(record('§5. ads withdrawal removes FPAU', !afterAds.includes('FPAU=')));
    results.push(record('§5. ads withdrawal PRESERVES unrelated cookie', afterAds.includes('unrelated=keep')));
    await ctx.close();
  }

  // ────────────── §6: sensitive-route cross after grant ──────────────
  // After granting consent on a non-sensitive page, click a link to a
  // sensitive page. Boundary guard forces a HARD nav. New document
  // does NOT inject GTM. No GA4/Ads request references the sensitive
  // URL in its payload.
  {
    const { ctx, page, counters } = await withPage(browser);
    const sensitiveUrls = [];
    page.on('request', (r) => {
      const url = r.url();
      if ((url.includes('google-analytics.com') || url.includes('googleads.g.doubleclick.net')) &&
          (url.includes('%2Fopportunities%2F') || url.includes('/opportunities/') || url.includes('%2Fadmin%2F'))) {
        sensitiveUrls.push(url);
      }
    });
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Accept All/i }).click();
    await page.waitForTimeout(1200);
    const preCrossGa = counters.ga4;
    // Find an /opportunities/ link and click it.
    await Promise.all([
      page.waitForURL('**/opportunities/**'),
      page.locator('a[href="/opportunities/"]').first().click(),
    ]);
    await page.waitForTimeout(1200);
    results.push(record('§6. post-grant client-nav to /opportunities → no NEW GA4 beacon', counters.ga4 === preCrossGa, `preCross=${preCrossGa} postCross=${counters.ga4}`));
    results.push(record('§6. no beacon carries a sensitive URL in payload', sensitiveUrls.length === 0, `leaked=${sensitiveUrls.length}`));
    results.push(record('§6. GTM loader not present in sensitive-page DOM', (await pageHasGtmLoaderInDOM(page)) === 0));
    await ctx.close();
  }

  // ────────────── Baseline carryover tests ──────────────

  // Persistence after refresh
  {
    const { ctx, page } = await withPage(browser);
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Accept All/i }).click();
    await page.waitForTimeout(500);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    results.push(record('7. persistence after refresh → banner NOT re-shown', !(await hasBanner(page))));
    results.push(record('7. persistence after refresh → still granted', (await readConsentState(page)).analytics_storage === 'granted'));
    await ctx.close();
  }

  // Persistence across EN/RU/ES
  {
    const { ctx, page } = await withPage(browser);
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Accept All/i }).click();
    await page.waitForTimeout(500);
    for (const locale of ['ru', 'es']) {
      await page.goto(`${BASE}/${locale}/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      results.push(record(`8. persistence across /${locale}/ → no re-prompt`, !(await hasBanner(page))));
    }
    await ctx.close();
  }

  // Sensitive route direct nav
  {
    const { ctx, page, counters } = await withPage(browser);
    await page.goto(`${BASE}/opportunities/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(1000);
    results.push(record('9. /opportunities (direct) → no GTM loader in DOM', (await pageHasGtmLoaderInDOM(page)) === 0));
    results.push(record('9. /opportunities (direct) → banner suppressed', !(await hasBanner(page))));
    results.push(record('9. /opportunities (direct) → no GA4 beacon', counters.ga4 === 0, `ga4=${counters.ga4}`));
    results.push(record('9. /opportunities (direct) → no Ads beacon', counters.ads === 0, `ads=${counters.ads}`));
    await ctx.close();
  }

  await browser.close();

  const pass = results.filter(Boolean).length;
  const fail = results.length - pass;
  console.log(`\n${pass}/${results.length} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
