#!/usr/bin/env node
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const baseUrl = (process.argv[2] || 'http://127.0.0.1:4321').replace(/\/$/, '');
const outDir = process.argv[3] || '.screenshots/v2';
fs.mkdirSync(outDir, { recursive: true });

const viewports = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'mobile-390', width: 390, height: 844 },
];

const pages = [
  ['home', '/'],
  ['programs', '/programs'],
  ['english', '/programs/english'],
  ['emotional', '/programs/emotional-support'],
  ['life', '/programs/life-in-america'],
  ['career', '/programs/career'],
  ['start-business', '/programs/start-business'],
  ['buy-business', '/programs/buy-business'],
  ['apply', '/apply'],
  ['apply-buy', '/apply/?program=buy-business'],
  ['volunteer', '/volunteer'],
  ['partners', '/partners'],
];

(async () => {
  const browser = await chromium.launch();
  for (const vp of viewports) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    for (const [name, pathName] of pages) {
      try {
        await page.goto(baseUrl + pathName, { waitUntil: 'networkidle', timeout: 20000 });
        await page.waitForTimeout(400);
        const file = path.join(outDir, `${name}_${vp.name}.png`);
        await page.screenshot({ path: file, fullPage: false });
        console.log('OK', file);
      } catch (e) {
        console.error('FAIL', name, vp.name, e.message);
      }
    }
    await context.close();
  }
  await browser.close();
})();
