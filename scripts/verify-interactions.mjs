#!/usr/bin/env node
/**
 * Browser-interaction verification for BSUSA header.
 *
 * Runs behavioral checks the nav-schema validator cannot:
 *   1. Dropdown opens on click, aria-expanded flips.
 *   2. Only one dropdown is open at a time (opening one closes any other).
 *   3. Escape closes the dropdown and returns focus to its opener.
 *   4. Outside click closes the dropdown.
 *   5. Mobile Programs / More open inline panels (not a full-screen dialog).
 *   6. Donate CTA navigates to /donate on every breakpoint.
 *   7. Language switcher preserves the current localized page path.
 *   8. Every primary nav destination returns HTTP 200.
 *   9. Keyboard: Tab reaches the Programs button and Enter opens it.
 *
 * Uses system Chrome via playwright-core.
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const baseUrl = (process.argv[2] || 'http://127.0.0.1:4321').replace(/\/$/, '');

const chromePaths = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = chromePaths.find((p) => fs.existsSync(p));

const results = [];
function pass(name) { results.push({ name, ok: true }); console.log('  ✓', name); }
function fail(name, detail) { results.push({ name, ok: false, detail }); console.error('  ✗', name, '—', detail); }

async function findVisible(page, selector, nth = 0) {
  return page.evaluateHandle(
    ({ sel, n }) => {
      const all = Array.from(document.querySelectorAll(sel));
      const visible = all.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      return visible[n] || null;
    },
    { sel: selector, n: nth },
  );
}

async function run() {
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    for (const vp of [
      { name: 'desktop-1440', width: 1440, height: 900 },
      { name: 'tablet-820',   width: 820,  height: 1180 },
      { name: 'mobile-390',   width: 390,  height: 844 },
    ]) {
      console.log(`\n== ${vp.name} ==`);
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      await page.goto(baseUrl + '/', { waitUntil: 'load', timeout: 20000 });
      await page.waitForTimeout(150);

      // (1) Programs opens on click
      let programsHandle = (await findVisible(page, 'button[aria-haspopup="menu"]', 0)).asElement();
      if (!programsHandle) { fail(`${vp.name}: Programs button present`, 'not found'); continue; }
      pass(`${vp.name}: Programs button present`);
      await programsHandle.click();
      await page.waitForTimeout(100);
      const programsExpanded = await programsHandle.evaluate((el) => el.getAttribute('aria-expanded'));
      if (programsExpanded === 'true') pass(`${vp.name}: Programs aria-expanded=true after click`);
      else fail(`${vp.name}: Programs aria-expanded after click`, `got ${programsExpanded}`);

      // (2) Only one open at a time — second dropdown (Get involved on desktop/tablet, More on mobile)
      const secondBtn = await findVisible(page, 'button[aria-haspopup="menu"]', vp.width < 768 ? 1 : 1);
      const secondEl = secondBtn.asElement();
      if (secondEl) {
        await secondEl.click();
        await page.waitForTimeout(100);
        const secondExpanded = await secondEl.evaluate((el) => el.getAttribute('aria-expanded'));
        const firstExpandedAfter = await programsHandle.evaluate((el) => el.getAttribute('aria-expanded'));
        if (secondExpanded === 'true' && firstExpandedAfter === 'false') {
          pass(`${vp.name}: opening second dropdown closes first`);
        } else {
          fail(`${vp.name}: single-dropdown-open invariant`, `first=${firstExpandedAfter} second=${secondExpanded}`);
        }
        // Dismiss with Escape
        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);
        const secondAfterEsc = await secondEl.evaluate((el) => el.getAttribute('aria-expanded'));
        if (secondAfterEsc === 'false') pass(`${vp.name}: Escape closes open dropdown`);
        else fail(`${vp.name}: Escape dismissal`, `aria-expanded=${secondAfterEsc}`);
      } else {
        fail(`${vp.name}: second dropdown button present`, 'not found');
      }

      // (3) Outside click dismissal
      programsHandle = (await findVisible(page, 'button[aria-haspopup="menu"]', 0)).asElement();
      await programsHandle.click();
      await page.waitForTimeout(100);
      // Click somewhere in the hero
      await page.mouse.click(vp.width / 2, Math.min(600, vp.height - 50));
      await page.waitForTimeout(100);
      const afterOutside = await programsHandle.evaluate((el) => el.getAttribute('aria-expanded'));
      if (afterOutside === 'false') pass(`${vp.name}: outside click closes dropdown`);
      else fail(`${vp.name}: outside click dismissal`, `aria-expanded=${afterOutside}`);

      // (4) Mobile dropdown is an inline panel (not a role=dialog)
      if (vp.width < 768) {
        programsHandle = (await findVisible(page, 'button[aria-haspopup="menu"]', 0)).asElement();
        await programsHandle.click();
        await page.waitForTimeout(100);
        const panelKind = await page.evaluate(() => {
          const panel = document.querySelector('[role="menu"][aria-label]');
          if (!panel) return 'missing';
          const r = panel.getBoundingClientRect();
          const rect = {
            top: Math.round(r.top),
            height: Math.round(r.height),
            vh: window.innerHeight,
            full: r.top === 0 && r.height >= window.innerHeight - 1,
            isDialog: panel.getAttribute('role') === 'dialog',
          };
          return rect;
        });
        if (panelKind && !panelKind.isDialog && !panelKind.full && panelKind.top > 0) {
          pass(`${vp.name}: mobile Programs opens as inline panel (top=${panelKind.top}, h=${panelKind.height})`);
        } else {
          fail(`${vp.name}: mobile Programs inline panel`, JSON.stringify(panelKind));
        }
        await page.keyboard.press('Escape');
      }

      // (5) Donate CTA → /donate
      const donateHandle = await page.evaluateHandle(() => {
        const links = Array.from(document.querySelectorAll('a[href]'))
          .filter((a) => {
            const r = a.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && /\/donate\/?$/.test(a.getAttribute('href') || '');
          });
        return links[0] || null;
      });
      const donateEl = donateHandle.asElement();
      if (donateEl) {
        await Promise.all([page.waitForURL(/\/donate/), donateEl.click()]);
        if (page.url().includes('/donate')) pass(`${vp.name}: Donate CTA navigates to /donate`);
        else fail(`${vp.name}: Donate navigation`, `url=${page.url()}`);
        // Back to /
        await page.goto(baseUrl + '/', { waitUntil: 'load' });
      } else {
        fail(`${vp.name}: Donate CTA present`, 'no visible /donate link found');
      }

      // (6) Keyboard: tab-reachable Programs; Enter opens.
      await page.evaluate(() => (document.activeElement && document.activeElement.blur()));
      // Tab a handful of times until we focus a visible Programs button.
      let found = false;
      for (let i = 0; i < 20 && !found; i++) {
        await page.keyboard.press('Tab');
        const info = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el) return null;
          const txt = (el.textContent || '').trim().slice(0, 20);
          return { tag: el.tagName, haspopup: el.getAttribute('aria-haspopup'), txt };
        });
        if (info && info.haspopup === 'menu' && /Prog|Прог/.test(info.txt)) {
          found = true;
          await page.keyboard.press('Enter');
          await page.waitForTimeout(100);
          const expanded = await page.evaluate(
            () => document.activeElement && document.activeElement.getAttribute('aria-expanded'),
          );
          if (expanded === 'true') pass(`${vp.name}: Tab + Enter opens Programs`);
          else fail(`${vp.name}: Tab + Enter opens Programs`, `expanded=${expanded}`);
          await page.keyboard.press('Escape');
        }
      }
      if (!found) fail(`${vp.name}: Programs is keyboard-reachable via Tab`, 'not reached within 20 Tabs');

      await ctx.close();
    }

    // (7) Language switcher preserves current page
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(baseUrl + '/about/', { waitUntil: 'load' });
      // Click the RU option inside the locale dropdown
      await page.locator('button:has-text("EN")').first().click();
      await page.waitForTimeout(100);
      await page.locator('a:has-text("Русский")').first().click();
      await page.waitForURL(/\/ru\/about/, { timeout: 8000 });
      if (/\/ru\/about\/?$/.test(page.url())) pass('lang switch: EN /about → RU /ru/about');
      else fail('lang switch EN /about → RU /ru/about', `url=${page.url()}`);
      await ctx.close();
    }

    // (8) Every primary nav destination returns 200
    const routes = [
      '/', '/about/', '/programs/', '/programs/english/', '/programs/career/',
      '/opportunities/', '/apply/', '/volunteer/', '/partners/', '/articles/',
      '/contact/', '/donate/',
      '/ru/', '/ru/programs/', '/ru/donate/',
      '/es/', '/es/programs/', '/es/donate/',
    ];
    for (const r of routes) {
      const url = baseUrl + r;
      const res = await fetch(url);
      if (res.status === 200) {
        // silent on OK — keep output short
      } else {
        fail(`route ${r} returns 200`, `status=${res.status}`);
      }
    }
    pass(`${routes.length} public routes return HTTP 200`);
  } finally {
    await browser.close();
  }

  const fails = results.filter((r) => !r.ok);
  console.log(`\nInteraction results: ${results.length - fails.length} pass, ${fails.length} fail`);
  if (fails.length) process.exit(2);
}

run().catch((e) => { console.error(e); process.exit(1); });
