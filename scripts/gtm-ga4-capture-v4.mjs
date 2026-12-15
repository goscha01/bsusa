#!/usr/bin/env node
/**
 * v4 — definitive consent-sequencing test.
 *
 * Headed Chrome, installed channel. Each trial is a fresh browser context.
 *
 *   Trial A: baseline — no intervention, just load + wait + push test event
 *   Trial B: default-granted BEFORE GTM — addInitScript pushes consent default
 *   Trial C: update-granted AFTER GTM load — pushes consent update after
 *            initial page settles, then pushes test event
 *   Trial D: wait LONG (20 s) before pushing — maybe wait_for_update default
 *            timer flushes hits eventually
 *
 * Captures only google-analytics.com collect requests. The one that
 * produces hits in A/B/C/D identifies the correct remediation.
 */
import { chromium } from 'playwright';

const TARGET_URL = 'https://www.betterstartusa.org/donate/';
const GA4_COLLECT = /google-analytics\.com\/(g\/collect|r\/collect|collect)/;

async function runTrial(name, opts) {
  const browser = await chromium.launch({ headless: false, channel: 'chrome' });
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const page = await ctx.newPage();

  const collect = [];
  page.on('request', (r) => {
    if (GA4_COLLECT.test(r.url())) {
      // Extract event name from URL
      const m = r.url().match(/[?&]en=([^&]+)/);
      collect.push({ en: m ? decodeURIComponent(m[1]) : '?', url: r.url().slice(0, 200) });
    }
  });

  if (opts.injectConsentDefault) {
    await page.addInitScript(() => {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(['consent', 'default', {
        analytics_storage: 'granted',
      }]);
    });
  }

  await page.goto(TARGET_URL, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(3000);

  if (opts.consentUpdateAfterLoad) {
    await page.evaluate(() => {
      window.dataLayer.push(['consent', 'update', {
        analytics_storage: 'granted',
      }]);
    });
    await page.waitForTimeout(2000);
  }

  if (opts.waitLong) {
    await page.waitForTimeout(20000);
  }

  // Push isolated test event
  await page.evaluate(() => {
    window.dataLayer.push({
      event: 'donation_completed_test',
      transaction_id: 'PW-V4-' + Date.now(),
      value: 0.01, currency: 'USD',
      frequency: 'one_time', donor_type: 'individual',
      contribution_type: 'charitable_donation', is_test: true,
    });
  });
  await page.waitForTimeout(3000);

  await browser.close();
  return { name, collect };
}

console.log('→ A: baseline');
const a = await runTrial('A/baseline', {});

console.log('→ B: consent default:granted injected BEFORE GTM');
const b = await runTrial('B/consent-default-before', { injectConsentDefault: true });

console.log('→ C: consent UPDATE:granted AFTER GTM load (then test event)');
const c = await runTrial('C/consent-update-after', { consentUpdateAfterLoad: true });

console.log('→ D: wait 20 s before test event (lets default timers expire)');
const d = await runTrial('D/wait-long', { waitLong: true });

function summary(t) {
  console.log(`\n--- ${t.name} ---`);
  console.log(`  collect count: ${t.collect.length}`);
  for (const r of t.collect) console.log(`    en=${r.en}`);
}
summary(a); summary(b); summary(c); summary(d);

console.log('\n=== conclusion ===');
if (c.collect.length > 0 && a.collect.length === 0 && b.collect.length === 0) {
  console.log('Consent UPDATE after load unblocks collection; DEFAULT alone does not.');
  console.log('Root cause: Google tag firing on Consent Initialization enters wait-for-update state;');
  console.log('without a CMP ever sending `update`, hits are suppressed indefinitely.');
  console.log('Fix: change the Google tag firing trigger from "Consent Initialization - All Pages"');
  console.log('to "Initialization - All Pages" (or "All Pages"), so it does not enter the consent-wait path.');
} else if (a.collect.length > 0) {
  console.log('Baseline works — no fix needed.');
} else if (d.collect.length > 0) {
  console.log('Hits appear after a long wait — wait_for_update timer is active; default timeout eventually flushes.');
} else {
  console.log('No trial produced collect requests. Root cause is elsewhere.');
}
