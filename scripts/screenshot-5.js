#!/usr/bin/env node
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const baseUrl = (process.argv[2] || 'http://127.0.0.1:4321').replace(/\/$/, '');
const outDir = process.argv[3] || '.screenshots/after';
fs.mkdirSync(outDir, { recursive: true });

const viewports = [
  { name: 'desktop-1920', width: 1920, height: 1080 },
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'desktop-1280', width: 1280, height: 800 },
  { name: 'tablet-768',   width: 768,  height: 1024 },
  { name: 'mobile-390',   width: 390,  height: 844 },
];

(async () => {
  const browser = await chromium.launch();
  for (const vp of viewports) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.goto(baseUrl + '/', { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(600);
    const file = path.join(outDir, `home_${vp.name}.png`);
    await page.screenshot({ path: file, fullPage: false });
    console.log('OK', file);
    await context.close();
  }
  await browser.close();
})();
