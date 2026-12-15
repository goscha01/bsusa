#!/usr/bin/env node
/**
 * Isolated reproduction: same container (GTM-PF9FKC9S), same measurement ID
 * (G-16MNJQJTSE), two different bootstrap snippets.
 *
 *   Trial A: Google's official documented GTM snippet (includes gtm.start push)
 *   Trial B: BSUSA site's current bootstrap (dataLayer init only, no gtm.start push)
 *
 * Captures every request to any Google host, with method, status, and failure
 * reason. If A produces /g/collect requests and B does not, the divergence
 * identified in pages/_document.tsx is confirmed as the root cause.
 */
import { chromium } from 'playwright';

const GTM_ID = 'GTM-PF9FKC9S';
const GOOGLE_HOST = /googletagmanager\.com|google-analytics\.com|analytics\.google\.com/;
// Modern GA4 sends collection hits to EITHER host. Both must be counted.
const MP = /(google-analytics\.com|analytics\.google\.com)\/(g\/)?collect/;

async function runTrial(label, headHtml) {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ baseURL: 'https://example.com/' });
  const page = await ctx.newPage();
  const net = { requests: [], responses: [], failures: [] };

  page.on('request', (r) => {
    const u = r.url();
    if (GOOGLE_HOST.test(u)) {
      net.requests.push({ method: r.method(), url: u, redirect: r.redirectedFrom()?.url() });
    }
  });
  page.on('response', (r) => {
    const u = r.url();
    if (GOOGLE_HOST.test(u)) {
      net.responses.push({ status: r.status(), url: u });
    }
  });
  page.on('requestfailed', (r) => {
    const u = r.url();
    if (GOOGLE_HOST.test(u)) {
      net.failures.push({ url: u, failure: r.failure() });
    }
  });

  await page.goto('https://example.com/');
  const html = `<!doctype html><html><head><meta charset="utf-8">${headHtml}</head><body>trial ${label}</body></html>`;
  await page.setContent(html, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(5000);

  const dlState = await page.evaluate(() => ({
    length: (window.dataLayer || []).length,
    events: (window.dataLayer || []).filter((x) => x && typeof x === 'object' && !Array.isArray(x)).map((x) => x.event || '(no-event-key)'),
    firstEntry: (window.dataLayer || [])[0],
    gtmStart: (window.dataLayer || []).find((x) => x && typeof x === 'object' && x['gtm.start']) || null,
  }));

  await browser.close();
  return { label, net, dlState };
}

// Google's official snippet
const OFFICIAL = `<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start': new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');</script>`;

// BSUSA site's current bootstrap (from pages/_document.tsx)
const BSUSA = `<script>window.dataLayer = window.dataLayer || [];</script><script async src="https://www.googletagmanager.com/gtm.js?id=${GTM_ID}"></script>`;

function summarize(t) {
  console.log(`\n=== Trial ${t.label} ===`);
  console.log(`  dataLayer length:     ${t.dlState.length}`);
  console.log(`  dataLayer events:     ${JSON.stringify(t.dlState.events)}`);
  console.log(`  first dataLayer entry:${JSON.stringify(t.dlState.firstEntry).slice(0,160)}`);
  console.log(`  gtm.start present:    ${t.dlState.gtmStart ? 'YES' : 'NO'}`);
  console.log(`  Total requests:       ${t.net.requests.length}`);
  for (const r of t.net.requests) {
    const status = t.net.responses.find((x) => x.url === r.url)?.status ?? '?';
    const marker = MP.test(r.url) ? '→ COLLECT' : '';
    console.log(`    [${status}] ${r.method} ${r.url.slice(0, 160)} ${marker}`);
  }
  console.log(`  Failures:             ${t.net.failures.length}`);
  for (const f of t.net.failures) console.log(`    FAILED ${f.url} — ${JSON.stringify(f.failure)}`);
  const collects = t.net.requests.filter((r) => MP.test(r.url));
  console.log(`  >>> /g/collect count: ${collects.length} <<<`);
}

console.log(`→ Trial A: Google's OFFICIAL GTM snippet`);
const A = await runTrial('A-OFFICIAL', OFFICIAL);
summarize(A);

console.log(`\n→ Trial B: BSUSA's CURRENT bootstrap (from pages/_document.tsx)`);
const B = await runTrial('B-BSUSA', BSUSA);
summarize(B);

console.log('\n=== DIVERGENCE ANALYSIS ===');
const aCollect = A.net.requests.filter((r) => MP.test(r.url)).length;
const bCollect = B.net.requests.filter((r) => MP.test(r.url)).length;
console.log(`  Official snippet /g/collect:  ${aCollect}`);
console.log(`  BSUSA bootstrap /g/collect:   ${bCollect}`);
if (aCollect > 0 && bCollect === 0) {
  console.log(`\n  DIVERGENCE CONFIRMED: Official snippet succeeds, BSUSA bootstrap fails.`);
  console.log(`  First divergence: dataLayer entry 0 — official pushes {gtm.start, event:'gtm.js'},`);
  console.log(`  BSUSA pushes nothing before gtm.js library loads.`);
} else if (aCollect === 0 && bCollect === 0) {
  console.log(`\n  Both failed — divergence is elsewhere.`);
}
