#!/usr/bin/env node
/**
 * Capture the four requested consent UI screenshots (desktop + mobile).
 * Run against `next dev` on :3000.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const OUT = path.resolve('.screenshots/consent');
fs.mkdirSync(OUT, { recursive: true });

async function capture(browser, label, viewport, action) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: viewport.width < 600 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(500);
  if (action) await action(page);
  await page.waitForTimeout(400);
  const file = path.join(OUT, `${label}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log('OK', path.relative(process.cwd(), file));
  await ctx.close();
}

async function main() {
  const browser = await chromium.launch();

  // Desktop 1440×900
  await capture(browser, '10-banner-desktop', { width: 1440, height: 900 });
  await capture(browser, '11-preferences-desktop', { width: 1440, height: 900 }, async (page) => {
    await page.getByRole('button', { name: /Preferences/i }).click();
    await page.waitForSelector('[role="dialog"]');
  });

  // Mobile 390×844
  await capture(browser, '12-banner-mobile', { width: 390, height: 844 });
  await capture(browser, '13-preferences-mobile', { width: 390, height: 844 }, async (page) => {
    await page.getByRole('button', { name: /Preferences/i }).click();
    await page.waitForSelector('[role="dialog"]');
  });

  // RU + ES banner (desktop) — confirm the i18n
  await capture(browser, '14-banner-ru', { width: 1440, height: 900 }, async (page) => {
    await page.goto(`${BASE}/ru/`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[aria-label*="cookie" i], [aria-label*="кук" i]');
  });
  await capture(browser, '15-banner-es', { width: 1440, height: 900 }, async (page) => {
    await page.goto(`${BASE}/es/`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[aria-label*="cookie" i]');
  });

  await browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
