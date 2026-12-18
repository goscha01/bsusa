#!/usr/bin/env node
/**
 * Browser-based verification of the analytics-privacy controls shipped
 * in PR-B/PR-C/PR-D. Executes the seven DevTools-Network scenarios
 * from [infra/analytics-privacy-audit.md §4](../infra/analytics-privacy-audit.md),
 * asserting that NO request to a Google analytics / ads endpoint is
 * emitted from a sensitive route, and that `document.referrer` on the
 * destination of a boundary-crossing navigation is origin-only.
 *
 * Runs against a local static server serving `out/`. Starts the server,
 * runs the scenarios, stops the server, prints a pass/fail report.
 *
 * Usage:
 *   NEXT_PUBLIC_GTM_ID=GTM-FAKE123 NEXT_PUBLIC_OPPORTUNITIES_API_URL=... \
 *     npm run build
 *   node scripts/verify-analytics-privacy.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..');
const OUT = path.join(ROOT, 'out');
const PORT = 4821;
const BASE = `http://127.0.0.1:${PORT}`;

// Google / tracking hosts whose requests must NEVER originate from a
// sensitive page. Match is on the URL hostname substring.
const BLOCKED_HOSTS = [
  'googletagmanager.com',
  'google-analytics.com',
  'analytics.google.com',
  'doubleclick.net',
  'googleadservices.com',
  'googlesyndication.com',
];

// Starts a bare-bones static file server over `out/`. Mimics the
// CloudFront + S3 index.html rewrite rule so client-side nav behaves
// the same way as in production.
function startServer() {
  const server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url, BASE);
      let pathname = decodeURIComponent(url.pathname);
      if (pathname.endsWith('/')) pathname = pathname + 'index.html';
      else if (!/\.[a-z0-9]{1,6}$/i.test(pathname)) pathname = pathname + '/index.html';
      const filePath = path.join(OUT, pathname);
      if (!filePath.startsWith(OUT)) {
        res.writeHead(403).end();
        return;
      }
      fs.readFile(filePath, (err, data) => {
        if (err) {
          res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        const type =
          ext === '.html' ? 'text/html; charset=utf-8'
          : ext === '.css' ? 'text/css'
          : ext === '.js' ? 'application/javascript'
          : ext === '.svg' ? 'image/svg+xml'
          : ext === '.png' ? 'image/png'
          : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
          : ext === '.xml' ? 'application/xml'
          : 'application/octet-stream';
        res.writeHead(200, { 'content-type': type });
        res.end(data);
      });
    } catch {
      res.writeHead(500).end();
    }
  });
  return new Promise((resolve) => server.listen(PORT, '127.0.0.1', () => resolve(server)));
}

function isBlockedHost(url) {
  try {
    const host = new URL(url).host;
    return BLOCKED_HOSTS.some((h) => host.includes(h));
  } catch {
    return false;
  }
}

function isSensitivePath(pathname) {
  return /^\/(ru\/|es\/)?(opportunities|admin)(\/|$)/.test(pathname);
}

const results = [];
function record(scenario, pass, detail) {
  results.push({ scenario, pass, detail });
  console.log(`${pass ? '✓' : '✗'} ${scenario}${detail ? ' — ' + detail : ''}`);
}

async function runScenario(browser, name, fn) {
  const context = await browser.newContext();
  const tracked = { requests: [], sensitiveRequests: [] };
  const page = await context.newPage();
  // Record every outgoing analytics-host request + which URL it fired FROM.
  page.on('request', (req) => {
    const url = req.url();
    if (!isBlockedHost(url)) return;
    const fromUrl = req.frame().url();
    tracked.requests.push({ url, fromUrl });
    try {
      const fromPath = new URL(fromUrl).pathname;
      if (isSensitivePath(fromPath)) {
        tracked.sensitiveRequests.push({ url, fromUrl });
      }
    } catch { /* ignore */ }
  });
  try {
    await fn(page, tracked);
  } catch (e) {
    record(name, false, `threw ${e.message}`);
    await context.close();
    return;
  }
  // Primary assertion: no Google tracking request originated from a
  // sensitive page URL during this scenario.
  const violations = tracked.sensitiveRequests;
  if (violations.length === 0) {
    record(name, true);
  } else {
    record(name, false, `${violations.length} tracking hits from sensitive pages: ${violations.map((v) => `${new URL(v.url).host} ← ${new URL(v.fromUrl).pathname}`).slice(0, 3).join('; ')}`);
  }
  await context.close();
}

async function main() {
  if (!fs.existsSync(OUT)) {
    console.error(`ERROR: ${OUT} does not exist. Run 'npm run build' first.`);
    process.exit(2);
  }
  const server = await startServer();
  console.log(`static server: ${BASE}`);
  const browser = await chromium.launch();
  try {
    // Scenario 1: direct navigation to an opportunity detail page.
    await runScenario(browser, '1. Direct navigation to /opportunities/adaptive-swimming/', async (page) => {
      await page.goto(`${BASE}/opportunities/adaptive-swimming/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
    });

    // Scenario 2: homepage → opportunity (SPA click). The hard-nav guard
    // should force a full reload, so the opportunity page HTML has no
    // GTM injected and no gtag is in memory.
    await runScenario(browser, '2. Homepage → opportunity (boundary crossing)', async (page) => {
      await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      // Click the Opportunities nav link
      const link = page.locator('a[href="/opportunities/"]').first();
      await link.click();
      await page.waitForURL('**/opportunities/', { timeout: 5000 });
      await page.waitForTimeout(500);
    });

    // Scenario 3: donate → opportunity. Hard-nav again.
    await runScenario(browser, '3. Donate → opportunity (boundary crossing)', async (page) => {
      await page.goto(`${BASE}/donate/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      // Click the Opportunities nav link
      const link = page.locator('a[href="/opportunities/"]').first();
      await link.click();
      await page.waitForURL('**/opportunities/', { timeout: 5000 });
      await page.waitForTimeout(500);
    });

    // Scenario 4: opportunity → donate. Hard-nav should trigger. We
    // assert that the destination page's document.referrer is origin-only.
    await runScenario(browser, '4. Opportunity → donate (referrer strip)', async (page) => {
      await page.goto(`${BASE}/opportunities/adaptive-swimming/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      // Click the Donate button. We know from PR-A/B header that it's an <a>.
      const donateLink = page.locator('a[href="/donate/"]').first();
      await donateLink.click();
      await page.waitForURL('**/donate/', { timeout: 5000 });
      await page.waitForTimeout(500);
      const referrer = await page.evaluate(() => document.referrer);
      const expected = BASE + '/';
      if (referrer !== expected && referrer !== BASE) {
        throw new Error(`referrer not stripped — got ${referrer}, expected ${expected}`);
      }
    });

    // Scenario 5: /opportunities/.../ → /ru/opportunities/.../ (within-sensitive).
    // Both are sensitive — no boundary crossing — SPA nav is fine.
    await runScenario(browser, '5. EN opportunity → RU opportunity (both sensitive)', async (page) => {
      await page.goto(`${BASE}/opportunities/adaptive-swimming/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      await page.goto(`${BASE}/ru/opportunities/adaptive-swimming/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
    });

    // Scenario 6: sensitive route admin. Should not load GTM.
    await runScenario(browser, '6. /admin (sensitive) direct nav', async (page) => {
      await page.goto(`${BASE}/admin/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
    });

    // Scenario 7: back/forward across boundary. Trigger a popstate.
    await runScenario(browser, '7. Browser back across boundary', async (page) => {
      await page.goto(`${BASE}/donate/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(300);
      await page.goto(`${BASE}/opportunities/adaptive-swimming/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(300);
      await page.goBack({ waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
    });
  } finally {
    await browser.close();
    server.close();
  }

  // Summary
  console.log('');
  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;
  console.log(`${passed}/${results.length} scenarios pass`);
  if (failed > 0) {
    console.error('FAIL');
    process.exit(1);
  }
  console.log('PASS');
}

main().catch((e) => {
  console.error('verify-analytics-privacy failed:', e);
  process.exit(2);
});
