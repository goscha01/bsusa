#!/usr/bin/env node
/**
 * Automated browser capture for the GA4/GTM pipeline on
 * https://www.betterstartusa.org/donate/.
 *
 * Does NOT inject a production `donation_completed` event. Uses the
 * isolated `donation_completed_test` suffix so no Google Ads conversion
 * can be created by this run.
 *
 * Captures:
 *   - Every request to googletagmanager.com, google-analytics.com, analytics.google.com
 *   - Request failures (blocking reason, net error)
 *   - Browser console messages (log, warn, error)
 *   - GTM/GA4 runtime state: window.google_tag_manager keys, dataLayer snapshot,
 *     recorded gtag('consent',...) calls
 *   - Response status for every GA4 collect call
 */
import { chromium } from 'playwright';

const TARGET_URL = 'https://www.betterstartusa.org/donate/';
const GA4_COLLECT = /google-analytics\.com\/(g\/collect|r\/collect|collect)/;
const GTAG_LIB = /googletagmanager\.com\/gtag\/js/;
const GTM_LIB = /googletagmanager\.com\/gtm\.js/;

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
});
const page = await context.newPage();

const captured = {
  requests: [],      // every request to Google tag/analytics endpoints
  responses: [],
  failures: [],
  console: [],
  errors: [],
};

page.on('request', (req) => {
  const url = req.url();
  if (GTM_LIB.test(url) || GTAG_LIB.test(url) || GA4_COLLECT.test(url)) {
    captured.requests.push({
      t: Date.now(),
      method: req.method(),
      url,
      resourceType: req.resourceType(),
      postData: req.postData() || null,
    });
  }
});
page.on('response', async (res) => {
  const url = res.url();
  if (GTM_LIB.test(url) || GTAG_LIB.test(url) || GA4_COLLECT.test(url)) {
    captured.responses.push({ t: Date.now(), url, status: res.status(), statusText: res.statusText() });
  }
});
page.on('requestfailed', (req) => {
  const url = req.url();
  if (GTM_LIB.test(url) || GTAG_LIB.test(url) || GA4_COLLECT.test(url)) {
    captured.failures.push({ t: Date.now(), url, failure: req.failure() });
  }
});
page.on('console', (msg) => {
  const text = msg.text();
  if (/gtag|gtm|google|consent|dataLayer|analytics/i.test(text)) {
    captured.console.push({ t: Date.now(), type: msg.type(), text });
  }
});
page.on('pageerror', (err) => {
  captured.errors.push({ t: Date.now(), message: err.message });
});

console.log(`\n→ Loading ${TARGET_URL}`);
const nav = await page.goto(TARGET_URL, { waitUntil: 'networkidle', timeout: 60000 });
console.log(`  navigation status: ${nav?.status()}`);

// Give GTM + any async dataLayer settling 3 seconds past networkidle.
await page.waitForTimeout(3000);

const stateBeforePush = await page.evaluate(() => {
  const result = {
    gtmKeys: Object.keys(window.google_tag_manager || {}),
    dataLayerLength: (window.dataLayer || []).length,
    dataLayerConsentCalls: (window.dataLayer || [])
      .filter((x) => Array.isArray(x) && x[0] === 'consent')
      .map((x) => ({ action: x[1], payload: x[2] })),
    dataLayerEvents: (window.dataLayer || [])
      .filter((x) => x && typeof x === 'object' && !Array.isArray(x) && x.event)
      .map((x) => x.event),
    hasGtagShim: typeof window.gtag === 'function',
    documentDomain: document.location.hostname,
    documentTitle: document.title,
    hasCspMeta: !!document.querySelector('meta[http-equiv="Content-Security-Policy"]'),
  };
  // Probe tracker internal state via google_tag_manager if possible
  try {
    const t = window.google_tag_manager?.['G-16MNJQJTSE'];
    if (t) {
      result.trackerKeys = Object.keys(t).slice(0, 20);
    }
  } catch (e) { result.trackerErr = String(e); }
  return result;
});

console.log(`\n=== State after page load (${stateBeforePush.dataLayerLength} dataLayer entries) ===`);
console.log(JSON.stringify(stateBeforePush, null, 2));

console.log('\n=== Firing isolated test event (donation_completed_test) ===');
await page.evaluate(() => {
  window.dataLayer.push({
    event: 'donation_completed_test',
    transaction_id: 'PLAYWRIGHT-' + Date.now(),
    value: 0.01,
    currency: 'USD',
    frequency: 'one_time',
    donor_type: 'individual',
    contribution_type: 'charitable_donation',
    is_test: true,
  });
});

// Wait another 3 s for the GA4 beacon to flush.
await page.waitForTimeout(3000);

const stateAfterPush = await page.evaluate(() => ({
  dataLayerLength: (window.dataLayer || []).length,
  lastTwoEvents: (window.dataLayer || [])
    .filter((x) => x && typeof x === 'object' && !Array.isArray(x) && x.event)
    .slice(-2)
    .map((x) => x.event),
}));

await browser.close();

// Report
console.log('\n============================================================');
console.log('CAPTURE REPORT');
console.log('============================================================');
console.log(`\nGoogle-related requests (${captured.requests.length}):`);
for (const r of captured.requests) {
  const kind = GTM_LIB.test(r.url) ? 'gtm.js' : GTAG_LIB.test(r.url) ? 'gtag/js' : 'GA4 collect';
  console.log(`  [${kind}] ${r.method} ${r.url.slice(0, 120)}${r.url.length > 120 ? '…' : ''}`);
  if (r.postData) console.log(`    body: ${r.postData.slice(0, 160)}`);
}

console.log(`\nResponses (${captured.responses.length}):`);
for (const r of captured.responses) {
  const kind = GTM_LIB.test(r.url) ? 'gtm.js' : GTAG_LIB.test(r.url) ? 'gtag/js' : 'GA4 collect';
  console.log(`  [${kind}] ${r.status} ${r.statusText} ${r.url.slice(0, 100)}`);
}

console.log(`\nFailures (${captured.failures.length}):`);
for (const f of captured.failures) {
  console.log(`  ${f.url.slice(0, 120)} — ${JSON.stringify(f.failure)}`);
}

console.log(`\nConsole messages matching gtag/gtm/consent/etc (${captured.console.length}):`);
for (const c of captured.console) {
  console.log(`  [${c.type}] ${c.text.slice(0, 200)}`);
}

console.log(`\nPage errors (${captured.errors.length}):`);
for (const e of captured.errors) console.log(`  ${e.message}`);

console.log(`\nAfter push: dataLayer length ${stateAfterPush.dataLayerLength}, last two events: ${JSON.stringify(stateAfterPush.lastTwoEvents)}`);

// Classification
const collectCount = captured.requests.filter((r) => GA4_COLLECT.test(r.url)).length;
const gtmLoaded = captured.responses.some((r) => GTM_LIB.test(r.url) && r.status === 200);
const gtagLoaded = captured.responses.some((r) => GTAG_LIB.test(r.url) && r.status === 200);
const collectFailures = captured.failures.filter((f) => GA4_COLLECT.test(f.url));

console.log('\n=== CLASSIFICATION ===');
console.log(`  gtm.js loaded: ${gtmLoaded}`);
console.log(`  gtag/js loaded: ${gtagLoaded}`);
console.log(`  GA4 collect requests attempted: ${collectCount}`);
console.log(`  GA4 collect failures: ${collectFailures.length}`);
if (collectCount === 0 && gtagLoaded) {
  console.log(`  → Failure mode B: Google tag initialized, GA4 library loaded, but no collection request fired.`);
} else if (collectCount > 0 && collectFailures.length === collectCount) {
  console.log(`  → Failure mode C: Collection requests fired, but all failed/blocked.`);
} else if (collectCount > 0) {
  console.log(`  → Pipeline is firing — requests went out with status codes above.`);
}

process.exit(0);
