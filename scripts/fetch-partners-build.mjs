#!/usr/bin/env node
/**
 * Build-time DDB fetch for Partners + Community Resources. Writes the
 * published subset to `lib/.generated/partners-live.json` so the public
 * /partners page can be baked statically.
 *
 * Mirrors scripts/fetch-opportunities-build.mjs. On AWS-less builds
 * (local dev, PR previews), writes an empty manifest and the frontend
 * renders the standing "become a partner" inquiry form only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'lib', '.generated');
const OUT_FILE = path.join(OUT_DIR, 'partners-live.json');

fs.mkdirSync(OUT_DIR, { recursive: true });

function strList(a) {
  if (!a || !Array.isArray(a.L)) return [];
  return a.L.map((e) => (typeof e?.S === 'string' ? e.S : null)).filter((s) => s !== null);
}

function toMeta(it) {
  return {
    legalName: it.legalName?.S || '',
    resourceType: it.resourceType?.S === 'resource' ? 'resource' : 'partner',
    website: it.website?.S || '',
    logoUrl: it.logoUrl?.S || '',
    categories: strList(it.categories),
    counties: strList(it.counties),
    languages: strList(it.languages),
    published: it.published?.BOOL === true,
    displayOrder: it.displayOrder?.N ? Number(it.displayOrder.N) : 0,
    updatedAt: it.updatedAt?.S || '',
  };
}

async function fetchFromDdb() {
  let ddbModule;
  try {
    ddbModule = await import('@aws-sdk/client-dynamodb');
  } catch {
    console.log('[partners-build] @aws-sdk/client-dynamodb not available; empty manifest.');
    return null;
  }
  const { DynamoDBClient, ScanCommand } = ddbModule;
  const region = process.env.AWS_REGION || 'us-east-1';
  const table = process.env.PARTNERS_TABLE || 'bsusa-partners-prod';
  const client = new DynamoDBClient({ region });

  const all = [];
  let lastKey;
  try {
    do {
      const res = await client.send(
        new ScanCommand({ TableName: table, ExclusiveStartKey: lastKey }),
      );
      for (const it of res.Items || []) all.push(it);
      lastKey = res.LastEvaluatedKey;
    } while (lastKey);
  } catch (e) {
    const name = e?.name || 'unknown';
    if (name === 'ResourceNotFoundException') {
      console.log(`[partners-build] ${table} not found; empty manifest.`);
      return null;
    }
    console.log(`[partners-build] DDB scan failed (${name}); empty manifest.`);
    return null;
  }

  const bySlug = new Map();
  for (const it of all) {
    const pk = it.pk?.S;
    const sk = it.sk?.S;
    if (!pk || !sk || !pk.startsWith('PARTNER#')) continue;
    const slug = pk.slice('PARTNER#'.length);
    if (!bySlug.has(slug)) bySlug.set(slug, { meta: null, i18n: {} });
    const bucket = bySlug.get(slug);
    if (sk === 'META') bucket.meta = toMeta(it);
    else if (sk.startsWith('I18N#')) {
      const loc = sk.slice('I18N#'.length);
      if (loc === 'en' || loc === 'ru' || loc === 'es') {
        bucket.i18n[loc] = { shortDescription: it.shortDescription?.S || '' };
      }
    }
  }

  const items = [];
  for (const [id, bucket] of bySlug) {
    if (!bucket.meta) continue;
    if (!bucket.meta.published) continue;
    if (bucket.meta.isSynthetic === true) continue; // audit §1
    items.push({ id, ...bucket.meta, i18n: bucket.i18n });
  }
  // Stable order so the prebuild manifest + public API agree.
  items.sort((a, b) => (a.displayOrder - b.displayOrder) || a.legalName.localeCompare(b.legalName));
  return items;
}

const items = await fetchFromDdb();
if (items === null) {
  fs.writeFileSync(OUT_FILE, JSON.stringify({ items: [] }, null, 2), 'utf8');
  console.log('[partners-build] wrote empty manifest.');
} else {
  fs.writeFileSync(OUT_FILE, JSON.stringify({ items }, null, 2), 'utf8');
  console.log(
    `[partners-build] wrote ${items.length} published partner(s)/resource(s): ${items.map((i) => `${i.id}(${i.resourceType})`).join(', ') || '—'}`,
  );
}
