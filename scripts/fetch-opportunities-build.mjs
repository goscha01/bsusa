#!/usr/bin/env node
/**
 * Build-time DDB fetch: loads every published opportunity from
 * `bsusa-opportunities-prod` and writes a full manifest to
 * `lib/.generated/opportunities-live.json`. The frontend's
 * `getStaticPaths` reads this JSON to decide which per-slug pages to
 * bake into `out/`, and the public index + detail pages read it at
 * render time so admin-created opportunities actually show up without
 * a code change.
 *
 * Why this exists:
 *   - Phase 1 ships with SwimRight in code (`lib/opportunities.ts` +
 *     `locales/<loc>/opportunities.json`) so a cold build with no AWS
 *     credentials still produces a working site (CI preview builds,
 *     local dev).
 *   - When an admin creates a NEW opportunity through the UI, it
 *     exists only in DynamoDB. For the next deploy to generate its
 *     static HTML AND surface it on the index, the build step must
 *     learn about it in full — structural fields AND all three
 *     locales of i18n content.
 *
 * Behavior:
 *   - If `AWS_*` credentials are available AND the DDB table exists,
 *     scans every row, groups by pk, and emits a full record per slug
 *     (meta + {en, ru, es} i18n). Draft and archived opportunities are
 *     dropped at this stage so they never reach the frontend.
 *   - If no AWS access OR the table doesn't exist, writes an empty
 *     manifest. The frontend falls back to the static registry in
 *     `lib/opportunities.ts`.
 *
 * Runs before `next build` via package.json's prebuild script.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'lib', '.generated');
const OUT_FILE = path.join(OUT_DIR, 'opportunities-live.json');

fs.mkdirSync(OUT_DIR, { recursive: true });

function strOrNull(a) {
  if (!a) return null;
  if (a.NULL) return null;
  return typeof a.S === 'string' ? a.S : null;
}
function numOrNull(a) {
  if (!a) return null;
  if (a.NULL) return null;
  if (typeof a.N === 'string') {
    const n = Number(a.N);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}
function strList(a) {
  if (!a || !Array.isArray(a.L)) return [];
  return a.L.map((e) => (typeof e?.S === 'string' ? e.S : null)).filter((s) => s !== null);
}

function toMeta(it) {
  return {
    status: it.status?.S || 'coming_soon',
    category: it.category?.S || 'other',
    providerId: it.providerId?.S || '',
    providerWebsite: it.providerWebsite?.S || '',
    serviceLocation: it.serviceLocation?.S || '',
    countiesServed: strList(it.countiesServed),
    languagesAvailable: strList(it.languagesAvailable),
    cost: it.cost?.S || 'free',
    capacityType: it.capacityType?.S || 'unknown',
    capacityMin: numOrNull(it.capacityMin),
    capacityMax: numOrNull(it.capacityMax),
    serviceStart: strOrNull(it.serviceStart),
    serviceEnd: strOrNull(it.serviceEnd),
    updatedAt: it.updatedAt?.S || '',
  };
}

function toI18n(it) {
  return {
    title: it.title?.S || '',
    summary: it.summary?.S || '',
    providerDisplayName: it.providerDisplayName?.S || '',
    funderDisplayName: it.funderDisplayName?.S || '',
    detailedDescription: it.detailedDescription?.S || '',
    eligibility: it.eligibility?.S || '',
    whatToExpect: it.whatToExpect?.S || '',
    costNote: it.costNote?.S || '',
    capacityNote: it.capacityNote?.S || '',
    windowNote: it.windowNote?.S || '',
    languageSupportNote: it.languageSupportNote?.S || '',
    metaTitle: it.metaTitle?.S || '',
    metaDescription: it.metaDescription?.S || '',
    ogDescription: it.ogDescription?.S || '',
  };
}

async function fetchFromDdb() {
  // Lazy-load the AWS SDK so that builds without AWS creds don't fail
  // on missing dependencies at parse time.
  let ddbModule;
  try {
    ddbModule = await import('@aws-sdk/client-dynamodb');
  } catch {
    console.log('[opportunities-build] @aws-sdk/client-dynamodb not available in frontend deps; using static fallback only.');
    return null;
  }
  const { DynamoDBClient, ScanCommand } = ddbModule;
  const region = process.env.AWS_REGION || 'us-east-1';
  const table = process.env.OPPORTUNITIES_TABLE || 'bsusa-opportunities-prod';
  const client = new DynamoDBClient({ region });

  // Full table scan, paginated. Opportunity rows are small and the
  // table only holds opportunities, so this stays bounded.
  const allItems = [];
  let lastKey;
  try {
    do {
      const res = await client.send(
        new ScanCommand({
          TableName: table,
          ExclusiveStartKey: lastKey,
        }),
      );
      for (const it of res.Items || []) allItems.push(it);
      lastKey = res.LastEvaluatedKey;
    } while (lastKey);
  } catch (e) {
    const name = e?.name || 'unknown';
    if (name === 'ResourceNotFoundException') {
      console.log(`[opportunities-build] ${table} not found; using static fallback only.`);
      return null;
    }
    // Network/credentials errors are non-fatal for the frontend build —
    // local dev + PR previews frequently have no AWS access.
    console.log(`[opportunities-build] DDB scan failed (${name}); using static fallback only.`);
    return null;
  }

  // Group rows by slug. Each slug has one META row and up to three
  // I18N#<locale> rows. Keep only opportunities with a META row AND
  // status not in (draft, archived).
  const bySlug = new Map();
  for (const it of allItems) {
    const pk = it.pk?.S;
    const sk = it.sk?.S;
    if (!pk || !sk || !pk.startsWith('OPP#')) continue;
    const slug = pk.slice('OPP#'.length);
    if (!bySlug.has(slug)) bySlug.set(slug, { meta: null, i18n: {} });
    const bucket = bySlug.get(slug);
    if (sk === 'META') {
      bucket.meta = toMeta(it);
    } else if (sk.startsWith('I18N#')) {
      const loc = sk.slice('I18N#'.length);
      if (loc === 'en' || loc === 'ru' || loc === 'es') {
        bucket.i18n[loc] = toI18n(it);
      }
    }
  }

  const items = [];
  for (const [slug, bucket] of bySlug) {
    if (!bucket.meta) continue;
    if (bucket.meta.status === 'draft' || bucket.meta.status === 'archived') continue;
    items.push({ slug, ...bucket.meta, i18n: bucket.i18n });
  }
  return items;
}

const items = await fetchFromDdb();
if (items === null) {
  fs.writeFileSync(OUT_FILE, JSON.stringify({ items: [] }, null, 2), 'utf8');
  console.log(`[opportunities-build] wrote empty manifest (fallback to static registry).`);
} else {
  fs.writeFileSync(OUT_FILE, JSON.stringify({ items }, null, 2), 'utf8');
  console.log(
    `[opportunities-build] fetched ${items.length} opportunities from DynamoDB: ${items.map((i) => `${i.slug}(${i.status})`).join(', ')}`,
  );
}
