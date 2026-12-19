#!/usr/bin/env node
/**
 * Build-time DDB fetch for published stories. Writes
 * `lib/.generated/stories-live.json`, which the public /stories/ page
 * + opportunity-detail stories block + homepage featured block all
 * read at render time.
 *
 * Mirrors fetch-opportunities-build.mjs. Writes an empty manifest when
 * AWS is unavailable (local dev) or the table doesn't exist yet.
 *
 * Privacy policy applied at manifest time (defense in depth; the
 * public API also strips these):
 *  - Only publicationStatus=published records are included.
 *  - beneficiaryEmail, satisfaction, assistanceDescription, outcome,
 *    suggestions, testimonial, parentAuthorized and admin fields are
 *    NEVER written to the manifest (admin-only).
 *  - displayAttribution is stripped when consentPublishName is false.
 *  - photoUrl is omitted when consentPublishPhoto is false.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'lib', '.generated');
const OUT_FILE = path.join(OUT_DIR, 'stories-live.json');

fs.mkdirSync(OUT_DIR, { recursive: true });

async function fetchFromDdb() {
  let ddbModule;
  try {
    ddbModule = await import('@aws-sdk/client-dynamodb');
  } catch {
    console.log('[stories-build] @aws-sdk/client-dynamodb not available; empty manifest.');
    return null;
  }
  const { DynamoDBClient, ScanCommand } = ddbModule;
  const region = process.env.AWS_REGION || 'us-east-1';
  const table = process.env.STORIES_TABLE || 'bsusa-stories-prod';
  const client = new DynamoDBClient({ region });

  const all = [];
  let lastKey;
  try {
    do {
      const res = await client.send(new ScanCommand({ TableName: table, ExclusiveStartKey: lastKey }));
      for (const it of res.Items || []) all.push(it);
      lastKey = res.LastEvaluatedKey;
    } while (lastKey);
  } catch (e) {
    const name = e?.name || 'unknown';
    if (name === 'ResourceNotFoundException') {
      console.log(`[stories-build] ${table} not found; empty manifest.`);
      return null;
    }
    console.log(`[stories-build] DDB scan failed (${name}); empty manifest.`);
    return null;
  }

  const bySlug = new Map();
  for (const it of all) {
    const pk = it.pk?.S;
    const sk = it.sk?.S;
    if (!pk || !sk || !pk.startsWith('STORY#')) continue;
    const id = pk.slice('STORY#'.length);
    if (!bySlug.has(id)) bySlug.set(id, { meta: null, i18n: {} });
    const bucket = bySlug.get(id);
    if (sk === 'META') bucket.meta = it;
    else if (sk.startsWith('I18N#')) {
      const loc = sk.slice('I18N#'.length);
      if (loc === 'en' || loc === 'ru' || loc === 'es') {
        bucket.i18n[loc] = {
          displayTitle: it.displayTitle?.S || '',
          displayBody: it.displayBody?.S || '',
          displayAttribution: it.displayAttribution?.S || '',
        };
      }
    }
  }

  const items = [];
  for (const [id, bucket] of bySlug) {
    const m = bucket.meta;
    if (!m) continue;
    if (m.publicationStatus?.S !== 'published') continue;
    if (m.isSynthetic?.BOOL === true) continue; // audit §1
    const consentName = m.consentPublishName?.BOOL === true;
    const consentPhoto = m.consentPublishPhoto?.BOOL === true;
    const i18n = {};
    for (const loc of Object.keys(bucket.i18n)) {
      const entry = bucket.i18n[loc];
      i18n[loc] = {
        displayTitle: entry.displayTitle,
        displayBody: entry.displayBody,
        displayAttribution: consentName ? entry.displayAttribution : '',
      };
    }
    items.push({
      id,
      opportunitySlug: m.opportunitySlug?.S || null,
      featured: m.featured?.S === 'yes',
      featuredOrder: m.featuredOrder?.N ? Number(m.featuredOrder.N) : 0,
      publishedAt: m.publishedAt?.S || m.updatedAt?.S || '',
      hasPhoto: consentPhoto && !!m.publicPhotoUrl?.S,
      photoUrl: consentPhoto ? (m.publicPhotoUrl?.S || '') : '',
      i18n,
    });
  }

  items.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  return items;
}

const items = await fetchFromDdb();
if (items === null) {
  fs.writeFileSync(OUT_FILE, JSON.stringify({ items: [] }, null, 2), 'utf8');
  console.log('[stories-build] wrote empty manifest.');
} else {
  fs.writeFileSync(OUT_FILE, JSON.stringify({ items }, null, 2), 'utf8');
  console.log(`[stories-build] wrote ${items.length} published story(ies).`);
}
