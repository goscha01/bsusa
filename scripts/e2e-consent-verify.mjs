#!/usr/bin/env node
/**
 * Automated acceptance for the cookie consent + Google Consent Mode v2
 * integration. Runs against `next dev` on :3000 by default.
 *
 * Covers the 13 acceptance tests from the spec:
 *   1. First visit without stored consent → banner visible, consent=denied
 *   2. Accept All → analytics_storage + ad_storage granted, ad_personalization denied
 *   3. Reject All → all remain denied
 *   4. Analytics-only → analytics_storage granted, ad_* denied
 *   5. Ad measurement only → ad_storage + ad_user_data granted, analytics denied
 *   6. Withdrawal → previous grant flipped to denied + _ga cookies cleared
 *   7. Persistence after refresh
 *   8. Persistence across EN/RU/ES
 *   9. Sensitive route (/opportunities) direct nav → no GTM
 *  10. Sensitive route client-side nav → no GTM
 *  11. No duplicate GTM scripts
 *  12. No tracking requests to google-analytics.com before consent
 *  13. (manual) Google Tag Assistant parity — out of scope here
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const OUT = path.resolve('.screenshots/consent');
fs.mkdirSync(OUT, { recursive: true });

function record(label, pass, detail = '') {
  const icon = pass ? '✅' : '❌';
  console.log(`${icon} ${label}${detail ? ` — ${detail}` : ''}`);
  return pass;
}

async function readConsentState(page) {
  return page.evaluate(() => {
    const dl = (window.dataLayer || []);
    // Walk the dataLayer and apply gtag('consent','default'|'update', ...) to get the resolved state.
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

async function pageMentionsGTM(page) {
  const html = await page.content();
  return html.includes('googletagmanager.com/gtm.js') || /GTM-[A-Z0-9]+/.test(html);
}

async function trackedGaRequests(page) {
  const requests = [];
  page.on('request', (r) => {
    const url = r.url();
    // Analytics + Ads measurement endpoints. GTM container itself
    // (googletagmanager.com/gtm.js) is NOT counted — the spec allows
    // the container to load in Basic Consent Mode; only the actual
    // measurement pings must be gated. Google's g/collect is GA4's
    // beacon; googleads.g.doubleclick.net is the Ads beacon.
    if (url.includes('google-analytics.com') ||
        url.includes('googleads.g.doubleclick.net') ||
        /googletagmanager\.com\/gtag\/js/.test(url) ||
        /googletagmanager\.com\/.+\/gtag/.test(url)) {
      requests.push(url);
    }
  });
  return requests;
}

async function main() {
  const results = [];
  const browser = await chromium.launch();

  // Test 1: first visit without stored consent
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const gaReqs = await trackedGaRequests(page);
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(600);
    const banner = await hasBanner(page);
    const state = await readConsentState(page);
    const stored = await loadStoredConsent(page);
    results.push(record('1. first visit → banner visible', banner));
    results.push(record('1. first visit → all consent defaults are denied', state.analytics_storage === 'denied' && state.ad_storage === 'denied' && state.ad_user_data === 'denied' && state.ad_personalization === 'denied', JSON.stringify(state)));
    results.push(record('1. first visit → no stored decision', stored === null));
    results.push(record('12. no analytics/ads requests before consent', gaReqs.length === 0, gaReqs.length > 0 ? `${gaReqs.length} requests: ${gaReqs.slice(0, 2).join(', ')}` : '0 requests'));
    await page.screenshot({ path: path.join(OUT, '01-banner-visible.png'), fullPage: false });
    await ctx.close();
  }

  // Test 2: Accept All
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForSelector('[aria-label="Cookie consent"]');
    await page.getByRole('button', { name: /Accept All/i }).click();
    await page.waitForTimeout(400);
    const state = await readConsentState(page);
    const stored = await loadStoredConsent(page);
    results.push(record('2. Accept All → analytics_storage granted', state.analytics_storage === 'granted'));
    results.push(record('2. Accept All → ad_storage granted', state.ad_storage === 'granted'));
    results.push(record('2. Accept All → ad_user_data granted', state.ad_user_data === 'granted'));
    results.push(record('2. Accept All → ad_personalization still denied', state.ad_personalization === 'denied'));
    results.push(record('2. Accept All → stored { analytics:true, adMeasurement:true }', stored?.s?.analytics === true && stored?.s?.adMeasurement === true));
    results.push(record('2. Accept All → banner dismissed', !(await hasBanner(page))));
    await ctx.close();
  }

  // Test 3: Reject All
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForSelector('[aria-label="Cookie consent"]');
    await page.getByRole('button', { name: /Reject All/i }).click();
    await page.waitForTimeout(400);
    const state = await readConsentState(page);
    const stored = await loadStoredConsent(page);
    results.push(record('3. Reject All → analytics denied', state.analytics_storage === 'denied'));
    results.push(record('3. Reject All → ad_storage denied', state.ad_storage === 'denied'));
    results.push(record('3. Reject All → stored decision exists', stored !== null && stored?.s?.analytics === false));
    results.push(record('3. Reject All → banner dismissed', !(await hasBanner(page))));
    await ctx.close();
  }

  // Test 4: Analytics-only via Preferences
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Preferences/i }).click();
    await page.waitForSelector('[role="dialog"]');
    // Toggle only Analytics on
    await page.getByRole('checkbox', { name: /Analytics/i }).first().check({ force: true });
    await page.getByRole('button', { name: /Save preferences/i }).click();
    await page.waitForTimeout(400);
    const state = await readConsentState(page);
    const stored = await loadStoredConsent(page);
    results.push(record('4. Analytics-only → analytics granted', state.analytics_storage === 'granted'));
    results.push(record('4. Analytics-only → ad_storage denied', state.ad_storage === 'denied'));
    results.push(record('4. Analytics-only → stored { analytics:true, adMeasurement:false }', stored?.s?.analytics === true && stored?.s?.adMeasurement === false));
    await page.screenshot({ path: path.join(OUT, '04-preferences-analytics-only.png'), fullPage: false });
    await ctx.close();
  }

  // Test 5: Ad measurement only
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Preferences/i }).click();
    await page.waitForSelector('[role="dialog"]');
    await page.getByRole('checkbox', { name: /Advertising measurement/i }).first().check({ force: true });
    await page.getByRole('button', { name: /Save preferences/i }).click();
    await page.waitForTimeout(400);
    const state = await readConsentState(page);
    results.push(record('5. Ad measurement only → analytics denied', state.analytics_storage === 'denied'));
    results.push(record('5. Ad measurement only → ad_storage granted', state.ad_storage === 'granted'));
    results.push(record('5. Ad measurement only → ad_user_data granted', state.ad_user_data === 'granted'));
    results.push(record('5. Ad measurement only → ad_personalization still denied', state.ad_personalization === 'denied'));
    await ctx.close();
  }

  // Test 6: Withdrawal
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    // Grant first
    await page.getByRole('button', { name: /Accept All/i }).click();
    await page.waitForTimeout(300);
    // Simulate some GA cookies being set
    await page.evaluate(() => {
      document.cookie = '_ga=GA1.2.123456.123456; path=/';
      document.cookie = '_gid=GA1.2.1; path=/';
    });
    // Open footer settings
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('bsusa:open-cookie-settings')));
    await page.waitForSelector('[role="dialog"]');
    // Turn off both optional toggles
    await page.getByRole('checkbox', { name: /Analytics/i }).first().uncheck({ force: true });
    await page.getByRole('checkbox', { name: /Advertising measurement/i }).first().uncheck({ force: true });
    await page.getByRole('button', { name: /Save preferences/i }).click();
    await page.waitForTimeout(400);
    const state = await readConsentState(page);
    const cookies = await page.evaluate(() => document.cookie);
    results.push(record('6. Withdrawal → analytics flipped to denied', state.analytics_storage === 'denied'));
    results.push(record('6. Withdrawal → _ga cookies cleared', !cookies.includes('_ga=') && !cookies.includes('_gid=')));
    await ctx.close();
  }

  // Test 7: Persistence after refresh
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Accept All/i }).click();
    await page.waitForTimeout(300);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    const banner = await hasBanner(page);
    const state = await readConsentState(page);
    results.push(record('7. Persistence after refresh → banner NOT re-shown', !banner));
    results.push(record('7. Persistence after refresh → analytics still granted', state.analytics_storage === 'granted'));
    await ctx.close();
  }

  // Test 8: Persistence across EN/RU/ES
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Accept All/i }).click();
    await page.waitForTimeout(300);
    for (const locale of ['ru', 'es']) {
      await page.goto(`${BASE}/${locale}/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);
      const banner = await hasBanner(page);
      results.push(record(`8. Persistence across /${locale}/ → no re-prompt`, !banner));
    }
    await ctx.close();
  }

  // Test 9: Sensitive route direct nav → no GTM
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const gaReqs = await trackedGaRequests(page);
    await page.goto(`${BASE}/opportunities/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(800);
    const gtm = await pageMentionsGTM(page);
    const banner = await hasBanner(page);
    results.push(record('9. /opportunities (direct) → no GTM loader', !gtm));
    results.push(record('9. /opportunities (direct) → banner suppressed', !banner));
    results.push(record('9. /opportunities (direct) → no analytics requests', gaReqs.length === 0, `${gaReqs.length} requests`));
    await ctx.close();
  }

  // Test 10: Sensitive route client-side nav
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.getByRole('button', { name: /Accept All/i }).click();
    await page.waitForTimeout(400);
    // Click the Opportunities link in the nav (soft nav, but boundary guard
    // forces hard nav — either way we end up on /opportunities/)
    await Promise.all([
      page.waitForURL('**/opportunities/**'),
      page.locator('a[href="/opportunities/"]').first().click(),
    ]);
    await page.waitForTimeout(600);
    const gtm = await pageMentionsGTM(page);
    const banner = await hasBanner(page);
    results.push(record('10. client-nav → /opportunities → no GTM loader', !gtm));
    results.push(record('10. client-nav → /opportunities → banner suppressed', !banner));
    await ctx.close();
  }

  // Test 11: GTM loader lifecycle — zero before consent, exactly one
  // after Accept All, no duplicate after a subsequent consent update.
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
    const pre = await page.evaluate(() =>
      Array.from(document.querySelectorAll('script[src]')).filter((s) => (s.src || '').includes('googletagmanager.com/gtm.js')).length,
    );
    results.push(record('11. no GTM script before consent (Basic mode)', pre === 0, `${pre} tags`));
    await page.getByRole('button', { name: /Accept All/i }).click();
    await page.waitForTimeout(600);
    const post = await page.evaluate(() =>
      Array.from(document.querySelectorAll('script[src]')).filter((s) => (s.src || '').includes('googletagmanager.com/gtm.js')).length,
    );
    results.push(record('11. exactly one GTM script after Accept All', post === 1, `${post} tags`));
    // Second consent update must NOT inject a duplicate loader.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('bsusa:open-cookie-settings')));
    await page.waitForSelector('[role="dialog"]');
    await page.getByRole('button', { name: /Save preferences/i }).click();
    await page.waitForTimeout(400);
    const after = await page.evaluate(() =>
      Array.from(document.querySelectorAll('script[src]')).filter((s) => (s.src || '').includes('googletagmanager.com/gtm.js')).length,
    );
    results.push(record('11. no duplicate after second consent update', after === 1, `${after} tags`));
    await ctx.close();
  }

  await browser.close();

  const pass = results.filter(Boolean).length;
  const fail = results.length - pass;
  console.log(`\n${pass}/${results.length} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
