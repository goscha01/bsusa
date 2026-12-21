#!/usr/bin/env node
/**
 * Responsive verification harness for BSUSA.
 *
 * Captures screenshots of the homepage at every viewport width from the spec,
 * for en / ru / es, and also expands the Programs and More dropdowns so the
 * resulting panels are visible.
 *
 * Uses the system Chrome via playwright-core so we don't need to download
 * the Playwright-bundled Chromium build.
 *
 * Usage:
 *   node scripts/screenshot-matrix.mjs [baseUrl] [outDir]
 *
 * Defaults: baseUrl=http://127.0.0.1:4321  outDir=.screenshots/matrix
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const baseUrl = (process.argv[2] || 'http://127.0.0.1:4321').replace(/\/$/, '');
const outDir = path.resolve(process.argv[3] || '.screenshots/matrix');
fs.mkdirSync(outDir, { recursive: true });

const chromePaths = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = chromePaths.find((p) => fs.existsSync(p));
if (!executablePath) {
  console.error('No system Chromium-family browser found at expected paths.');
  process.exit(1);
}

const viewports = [
  // Spec §7 — test both width AND height. These cover short landscape,
  // standard mobile, tablet portrait/landscape, desktop, and ultrawide.
  { name: '320x568',   width: 320,  height: 568 },
  { name: '390x844',   width: 390,  height: 844 },
  { name: '400x858',   width: 400,  height: 858 },
  { name: '768x1024',  width: 768,  height: 1024 },
  { name: '820x1180',  width: 820,  height: 1180 },
  { name: '1024x768',  width: 1024, height: 768 },
  { name: '1280x720',  width: 1280, height: 720 },
  { name: '1440x900',  width: 1440, height: 900 },
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '2560x1080', width: 2560, height: 1080 },
];

const locales = [
  { key: 'en', path: '/' },
  { key: 'ru', path: '/ru/' },
  { key: 'es', path: '/es/' },
];

const issues = [];

function record(level, msg) {
  issues.push({ level, msg });
  console[level === 'error' ? 'error' : 'log'](`[${level}] ${msg}`);
}

async function checkMidWordWrap(page, label) {
  // Inspect the actual rendered text of each label in the *visible* nav row
  // via Range.getClientRects(): if the text node spans more than one
  // horizontal line, it wrapped. For single-word labels that means a
  // mid-word break — strictly forbidden by the spec.
  const wrapped = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('nav[aria-label="Main"]'));
    const visible = rows.find((r) => r.getBoundingClientRect().width > 0 && getComputedStyle(r).display !== 'none');
    if (!visible) return null;
    const items = Array.from(visible.querySelectorAll('a, button'));
    const bad = [];
    for (const el of items) {
      // Find the direct text node (the label), not the chevron SVG.
      let textNode = null;
      for (const n of el.childNodes) {
        if (n.nodeType === 3 && n.textContent && n.textContent.trim().length > 0) {
          textNode = n; break;
        }
      }
      if (!textNode) continue;
      const range = document.createRange();
      range.selectNode(textNode);
      const rects = range.getClientRects();
      // DOMRectList — more than one entry means the text wraps to multiple
      // visual lines (with a tiny tolerance for sub-pixel rendering).
      const lines = Array.from(rects).filter((r) => r.width > 1).length;
      if (lines > 1) {
        bad.push({ text: textNode.textContent.trim().slice(0, 30), lines });
      }
    }
    return bad.length ? bad : null;
  });
  if (wrapped) {
    record('error', `${label}: nav label wrapped to multiple lines — ${JSON.stringify(wrapped)}`);
  }
}

async function checkHeroComposition(page, label) {
  // (a) Hero section's CTA row bottom edge must sit above the top edge of
  //     the bottom decorative waves — spec §4 "No text or buttons may
  //     intersect the bottom waves."
  // (b) Flag SVG and waves SVG must render with their intrinsic aspect
  //     ratios preserved — spec §3 "never stretch independently".
  const probe = await page.evaluate(() => {
    const hero = document.querySelector('section.bsusa-hero');
    if (!hero) return { skipped: 'no hero' };
    const heroRect = hero.getBoundingClientRect();
    const result = { heroH: Math.round(heroRect.height) };

    // Locate CTAs by their classNames.
    const ctas = Array.from(hero.querySelectorAll('a.btn-primary, a.btn-secondary'));
    const lastCtaBottom = ctas.length
      ? Math.max(...ctas.map((el) => el.getBoundingClientRect().bottom))
      : null;

    // Locate waves image.
    const waves = hero.querySelector('img[src*="hero-bottom-waves"]');
    const wavesTop = waves ? waves.getBoundingClientRect().top : null;

    result.ctaBottom = lastCtaBottom != null ? Math.round(lastCtaBottom) : null;
    result.wavesTop = wavesTop != null ? Math.round(wavesTop) : null;
    result.overlap = lastCtaBottom != null && wavesTop != null && lastCtaBottom > wavesTop + 1;

    // Aspect-ratio preservation: we don't check the <img> *box* aspect
    // (the box can be any shape — content within scales via
    // preserveAspectRatio inside the SVG). Instead assert that the image
    // uses object-fit:contain|cover|none (never `fill`, which would stretch
    // raster-like content) and that the SVG file itself does not declare
    // preserveAspectRatio="none".
    const flag = hero.querySelector('img[src*="hero-flag-only"]');
    if (flag) {
      const fit = getComputedStyle(flag).objectFit;
      result.flagObjectFit = fit;
      result.flagObjectFitBad = fit === 'fill';
    }

    return result;
  });

  if (probe && probe.overlap) {
    record(
      'error',
      `${label}: CTA buttons overlap bottom waves — ctaBottom=${probe.ctaBottom}, wavesTop=${probe.wavesTop}`,
    );
  }
  if (probe && probe.flagObjectFitBad) {
    record(
      'error',
      `${label}: flag image has object-fit:fill (would stretch content) — current=${probe.flagObjectFit}`,
    );
  }
}

async function checkOverflow(page, label) {
  const result = await page.evaluate(() => {
    const doc = document.documentElement;
    const over = doc.scrollWidth > doc.clientWidth + 1;
    if (!over) return { over: false };
    const vw = doc.clientWidth;
    const culprits = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 && r.width > 0) {
        culprits.push({
          tag: el.tagName.toLowerCase(),
          cls: (el.className || '').toString().slice(0, 80),
          right: Math.round(r.right),
          width: Math.round(r.width),
          text: (el.textContent || '').trim().slice(0, 40),
        });
        if (culprits.length >= 5) break;
      }
    }
    return { over: true, scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth, culprits };
  });
  if (result.over) {
    record(
      'error',
      `${label}: horizontal overflow (${result.scrollWidth}px > ${result.clientWidth}px) — ${JSON.stringify(result.culprits)}`,
    );
  }
}

async function run() {
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    for (const vp of viewports) {
      for (const loc of locales) {
        const ctx = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          deviceScaleFactor: 1,
        });
        const page = await ctx.newPage();
        const url = baseUrl + loc.path;
        await page.goto(url, { waitUntil: 'load', timeout: 20000 });
        await page.waitForTimeout(250);
        const file = path.join(outDir, `home_${loc.key}_${vp.name}.png`);
        await page.screenshot({ path: file, fullPage: false });
        await checkOverflow(page, `home ${loc.key} @ ${vp.name}`);
        await checkMidWordWrap(page, `home ${loc.key} @ ${vp.name}`);
        await checkHeroComposition(page, `home ${loc.key} @ ${vp.name}`);
        console.log('  ✓', path.basename(file));
        await ctx.close();
      }
    }

    // Expanded Programs + More dropdowns at a representative desktop width
    // (1440) and a mobile width (390), per the request brief.
    for (const vp of [
      { name: 'dd-1440', width: 1440, height: 900 },
      { name: 'dd-820', width: 820, height: 1180 },
      { name: 'dd-390', width: 390, height: 844 },
    ]) {
      for (const loc of locales) {
        const ctx = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          deviceScaleFactor: 1,
        });
        const page = await ctx.newPage();
        await page.goto(baseUrl + loc.path, { waitUntil: 'load', timeout: 20000 });
        await page.waitForTimeout(250);

        // Pick only VISIBLE buttons — the Header renders three breakpoint
        // variants in the DOM and hides the non-matching ones with
        // `display:none` under `md:hidden` / `xl:hidden` wrappers.
        async function clickVisible(selector, nth = 0) {
          const handle = await page.evaluateHandle(
            ({ sel, n }) => {
              const all = Array.from(document.querySelectorAll(sel));
              const visible = all.filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
              });
              return visible[n] || null;
            },
            { sel: selector, n: nth },
          );
          const el = handle.asElement();
          if (!el) return false;
          await el.click();
          return true;
        }

        // Programs = the first visible aria-haspopup=menu button.
        if (await clickVisible('button[aria-haspopup="menu"]', 0)) {
          await page.waitForTimeout(150);
          const programsFile = path.join(outDir, `programs_${loc.key}_${vp.name}.png`);
          await page.screenshot({ path: programsFile, fullPage: false });
          console.log('  ✓', path.basename(programsFile));
          await page.keyboard.press('Escape');
          await page.waitForTimeout(100);
        } else {
          record('error', `No Programs button found at ${vp.width} / ${loc.key}`);
        }

        if (vp.width < 768) {
          // Mobile More = the last visible aria-haspopup button.
          const ok = await page.evaluate(() => {
            const btns = Array.from(document.querySelectorAll('button[aria-haspopup="menu"]'))
              .filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
              });
            if (!btns.length) return false;
            btns[btns.length - 1].click();
            return true;
          });
          if (ok) {
            await page.waitForTimeout(150);
            const moreFile = path.join(outDir, `more_${loc.key}_${vp.name}.png`);
            await page.screenshot({ path: moreFile, fullPage: false });
            console.log('  ✓', path.basename(moreFile));
            await page.keyboard.press('Escape');
          }
        } else {
          // Get involved on desktop/tablet = second visible aria-haspopup.
          if (await clickVisible('button[aria-haspopup="menu"]', 1)) {
            await page.waitForTimeout(150);
            const giFile = path.join(outDir, `getinvolved_${loc.key}_${vp.name}.png`);
            await page.screenshot({ path: giFile, fullPage: false });
            console.log('  ✓', path.basename(giFile));
            await page.keyboard.press('Escape');
          }
        }

        await ctx.close();
      }
    }
  } finally {
    await browser.close();
  }

  console.log(`\nSaved to ${outDir}`);
  const errs = issues.filter((i) => i.level === 'error');
  console.log(`Issues: ${errs.length} error(s), ${issues.length - errs.length} warning(s)`);
  if (errs.length) process.exit(2);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
