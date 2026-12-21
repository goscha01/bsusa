#!/usr/bin/env node
/**
 * Playwright capture of the admin form-builder UI for PR-D3-UX review.
 *
 * Six screenshots requested by the operator:
 *   1. collapsed field cards (opportunity editor landing state)
 *   2. expanded field editor
 *   3. conditional-visibility picker
 *   4. form preview modal
 *   5. missing-translation indicators
 *   6. manual application creation with custom fields
 *
 * Authentication: the admin UI gates on Google OIDC in production. For
 * E2E, `lib/admin/auth.tsx` honors `window.__e2e_admin_token` ONLY when
 * NODE_ENV !== 'production' — so this fixture is impossible to activate
 * against a prod build (Next tree-shakes the branch at build time).
 * We set the mock token via `addInitScript`.
 *
 * API: the admin API is mocked via `page.route()` so no real DDB access
 * is required. Canned opportunity + form schema data exercises every
 * code path the screenshots need.
 *
 * Usage:
 *   npm run dev        # separate terminal, must be running on 3000
 *   node scripts/e2e-admin-screenshots.mjs
 *
 * Output: .screenshots/admin/*.png
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const OUT = path.resolve('.screenshots/admin');
fs.mkdirSync(OUT, { recursive: true });

// Minimal unsigned JWT with the claims the admin UI's decodeJwtClaimsUnsafe reads.
// Signature segment is garbage — the backend authorizer rejects it, but for the
// UI-only screenshots we never hit the backend (API calls are mocked below).
function mockJwt() {
  const b64url = (o) =>
    Buffer.from(JSON.stringify(o))
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  const header = b64url({ alg: 'none', typ: 'JWT' });
  const payload = b64url({
    email: 'e2e-test@betterstartusa.org',
    name: 'E2E Reviewer',
    exp: Math.floor(Date.now() / 1000) + 3600,
    email_verified: true,
    hd: 'betterstartusa.org',
  });
  return `${header}.${payload}.signature-placeholder-not-verified`;
}

// Canned admin-API responses so the screenshots exercise the UI without a backend.
const MOCK_OPPORTUNITY_META = {
  pk: 'OPP#demo-opportunity',
  sk: 'META',
  status: 'draft',
  category: 'other',
  providerId: 'demo-provider',
  providerWebsite: 'https://example.org',
  serviceLocation: 'Miami, FL',
  countiesServed: ['miami-dade'],
  languagesAvailable: ['en', 'ru', 'es'],
  cost: 'free',
  capacityType: 'estimated',
  capacityMin: 1,
  capacityMax: 5,
  maxCapacity: 5,
  confirmedPlacements: 0,
  serviceStart: '2027-01-01',
  serviceEnd: '2027-06-30',
  createdAt: '2027-01-01T00:00:00Z',
  updatedAt: '2027-01-01T00:00:00Z',
};

const MOCK_I18N_EN = { pk: 'OPP#demo-opportunity', sk: 'I18N#en', title: 'Demo Opportunity', summary: 'A sample opportunity for the form-builder review.' };
const MOCK_I18N_RU = { pk: 'OPP#demo-opportunity', sk: 'I18N#ru', title: 'Демо-возможность', summary: '' };
const MOCK_I18N_ES = { pk: 'OPP#demo-opportunity', sk: 'I18N#es', title: '', summary: '' };

// Form schema designed to exercise every PR-D3-UX surface:
//  - dropdown (triggers conditional)
//  - longText with conditional visibility
//  - checkbox
//  - a field with English-only label (missing-translation indicator)
const MOCK_FORM = {
  fields: [
    {
      id: 'had_experience',
      type: 'select',
      required: false,
      options: [
        { value: 'yes', i18n: { en: { label: 'Yes' }, ru: { label: 'Да' }, es: { label: 'Sí' } } },
        { value: 'no', i18n: { en: { label: 'No' }, ru: { label: 'Нет' }, es: { label: 'No' } } },
      ],
      i18n: {
        en: { label: 'Has the child attended swimming lessons before?' },
        ru: { label: 'Ребёнок ранее посещал занятия по плаванию?' },
        es: { label: '¿El niño ha tomado clases de natación antes?' },
      },
    },
    {
      id: 'previous_experience_detail',
      type: 'longText',
      required: true,
      maxLength: 500,
      showIf: { fieldId: 'had_experience', equals: 'yes' },
      i18n: {
        en: { label: 'Please describe the previous swimming experience', placeholder: 'e.g. 4 months of weekly lessons…' },
        // RU + ES deliberately empty to trigger the missing-translation indicator
      },
    },
    {
      id: 'accessibility_needed',
      type: 'checkbox',
      required: false,
      i18n: {
        en: { label: 'The child has accessibility needs we should prepare for' },
        ru: { label: 'Нужна поддержка доступности' },
        es: { label: 'Necesita apoyo de accesibilidad' },
      },
    },
  ],
  updatedAt: '2027-01-01T00:00:00Z',
};

// Base URL for the admin API that the frontend calls. Must match
// NEXT_PUBLIC_OPPORTUNITIES_API_URL in the dev env (or whatever we set
// below via process.env). Intercepts match URLs starting with this.
const API_BASE = process.env.E2E_API_BASE || 'https://mock-admin-api.example.test';

async function mockAdminApi(page) {
  // Intercept only requests to the admin API base URL — NOT the page
  // navigation /admin/* pages (those must reach next dev).
  await page.route(`${API_BASE}/**`, async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    // GET /admin/opportunities  → list
    if (/\/admin\/opportunities\/?$/.test(url) && method === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [MOCK_OPPORTUNITY_META] }) });
    }
    // GET /admin/opportunities/{slug}
    if (/\/admin\/opportunities\/demo-opportunity\/?$/.test(url) && method === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [MOCK_OPPORTUNITY_META, MOCK_I18N_EN, MOCK_I18N_RU, MOCK_I18N_ES] }) });
    }
    // GET /admin/opportunities/{slug}/form
    if (/\/admin\/opportunities\/demo-opportunity\/form\/?$/.test(url) && method === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_FORM) });
    }
    // GET /admin/opportunities/{slug}/publication-status
    if (/\/publication-status\/?$/.test(url) && method === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ state: 'no_runs', publicUrlStatus: null }) });
    }
    // GET /admin/partners
    if (/\/admin\/partners\/?$/.test(url) && method === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) });
    }
    // GET /admin/applications
    if (/\/admin\/applications\/?$/.test(url) && method === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) });
    }
    // Anything else — empty 200 so the UI doesn't spin.
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  // Public endpoint used by the preview modal (synthetic data).
  await page.route(`${API_BASE}/public/opportunities/demo-opportunity`, async (route) => {
    // Preview modal doesn't actually hit this (it uses synthetic state passed as props),
    // but just in case:
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ opportunity: { slug: 'demo-opportunity', status: 'open', remainingAvailability: null, capacityType: 'unlimited', serviceStart: null, serviceEnd: null, capacityMin: null, capacityMax: null, confirmedPlacements: 0, countiesServed: [], languagesAvailable: [], cost: 'free', category: 'other', providerId: '', providerWebsite: '', serviceLocation: '' }, form: MOCK_FORM, i18n: {} }) });
  });
}

async function withAdminContext(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  await context.addInitScript(`window.__e2e_admin_token = ${JSON.stringify(mockJwt())};`);
  const page = await context.newPage();
  await mockAdminApi(page);
  return { context, page };
}

async function shot(page, name, extraWait = 400) {
  await page.waitForTimeout(extraWait);
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log('OK', path.relative(process.cwd(), file));
}

async function main() {
  const browser = await chromium.launch();

  // 1 + 2: collapsed field cards + expanded field editor
  {
    const { context, page } = await withAdminContext(browser);
    await page.goto(`${BASE}/admin/opportunities?slug=demo-opportunity`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForSelector('text=Application form', { timeout: 10000 });
    // Scroll to the form builder section
    await page.evaluate(() => {
      const h = Array.from(document.querySelectorAll('h2')).find((e) => e.textContent?.trim() === 'Application form');
      h?.scrollIntoView({ behavior: 'instant', block: 'start' });
    });
    await shot(page, '01-field-cards-collapsed');

    // Expand the first field (the dropdown)
    await page.getByText('Has the child attended swimming lessons before?').first().click();
    await shot(page, '02-field-editor-expanded');
    await context.close();
  }

  // 3: conditional-visibility configuration — expand the follow-up field
  {
    const { context, page } = await withAdminContext(browser);
    await page.goto(`${BASE}/admin/opportunities?slug=demo-opportunity`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForSelector('text=Application form', { timeout: 10000 });
    await page.evaluate(() => {
      const h = Array.from(document.querySelectorAll('h2')).find((e) => e.textContent?.trim() === 'Application form');
      h?.scrollIntoView({ behavior: 'instant', block: 'start' });
    });
    // Expand the previous_experience_detail field (has a conditional)
    await page.getByText('Please describe the previous swimming experience').first().click();
    // Open the conditional disclosure
    await page.getByText(/Edit visibility condition|Show this field only/).first().click();
    await shot(page, '03-conditional-visibility', 600);
    await context.close();
  }

  // 4: form preview modal
  {
    const { context, page } = await withAdminContext(browser);
    await page.goto(`${BASE}/admin/opportunities?slug=demo-opportunity`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForSelector('text=Application form', { timeout: 10000 });
    await page.getByRole('button', { name: /Preview form/ }).click();
    await page.waitForSelector('text=Preview — this is exactly how', { timeout: 10000 });
    await shot(page, '04-form-preview', 800);
    await context.close();
  }

  // 5: missing-translation indicators — switch to RU tab
  {
    const { context, page } = await withAdminContext(browser);
    await page.goto(`${BASE}/admin/opportunities?slug=demo-opportunity`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForSelector('text=Application form', { timeout: 10000 });
    await page.evaluate(() => {
      const h = Array.from(document.querySelectorAll('h2')).find((e) => e.textContent?.trim() === 'Application form');
      h?.scrollIntoView({ behavior: 'instant', block: 'start' });
    });
    // Click the RU locale tab inside the form builder
    const ruTab = page.locator('button', { hasText: /^RU$/ }).first();
    await ruTab.click();
    // Expand the field with incomplete RU translation
    await page.getByText('Please describe the previous swimming experience').first().click();
    await shot(page, '05-missing-translation-indicator', 600);
    await context.close();
  }

  // 6: manual application creation with custom fields
  {
    const { context, page } = await withAdminContext(browser);
    await page.goto(`${BASE}/admin/applications?action=new`, { waitUntil: 'networkidle', timeout: 30000 });
    // Wait for the dynamic schema to render
    await page.waitForSelector('text=Opportunity-specific questions', { timeout: 10000 }).catch(() => undefined);
    await shot(page, '06-manual-apply-dynamic', 1000);
    await context.close();
  }

  await browser.close();
  console.log(`\n${6} screenshots written to ${OUT}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
