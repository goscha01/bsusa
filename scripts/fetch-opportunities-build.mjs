#!/usr/bin/env node
/**
 * Build-time DDB fetch: loads the current set of published opportunity
 * slugs from `bsusa-opportunities-prod` and writes them to
 * `lib/.generated/opportunities-live.json`. The frontend's
 * `getStaticPaths` reads this JSON to decide which per-slug pages to
 * bake into `out/`.
 *
 * Why this exists:
 *   - Phase 1 ships with SwimRight in code (`lib/opportunities.ts`) so
 *     a cold build with no AWS credentials still produces a working
 *     site (CI preview builds, local dev).
 *   - When an admin creates a NEW opportunity through the UI, that
 *     opportunity exists only in DynamoDB. For the next deploy to
 *     generate its static HTML, the build step must learn about it.
 *
 * Behavior:
 *   - If `AWS_*` credentials are available AND the DDB table exists,
 *     fetches META rows with status != draft AND status != archived.
 *     Writes the slugs + localized titles/summaries/descriptions/
 *     eligibility to the JSON manifest.
 *   - If no AWS access OR the table doesn't exist, writes an empty
 *     manifest. `getStaticPaths` falls back to the static registry
 *     in `lib/opportunities.ts`.
 *
 * The frontend reads the manifest (via dynamic import) and MERGES the
 * two lists, deduplicating by slug. Priority: DDB wins (fresher). The
 * static registry is the fallback.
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
  try {
    const meta = await client.send(
      new ScanCommand({
        TableName: table,
        FilterExpression: 'sk = :meta AND #s <> :draft AND #s <> :archived',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: {
          ':meta': { S: 'META' },
          ':draft': { S: 'draft' },
          ':archived': { S: 'archived' },
        },
      }),
    );
    const items = (meta.Items || []).map((it) => {
      const slug = (it.pk?.S || '').slice('OPP#'.length);
      return {
        slug,
        status: it.status?.S || 'coming_soon',
        updatedAt: it.updatedAt?.S || '',
      };
    });
    return items;
  } catch (e) {
    const name = e?.name || 'unknown';
    if (name === 'ResourceNotFoundException') {
      console.log(`[opportunities-build] ${table} not found; using static fallback only.`);
      return null;
    }
    // Network/credentials errors are non-fatal for the frontend build —
    // local dev + PR previews frequently have no AWS access.
    console.log(`[opportunities-build] DDB fetch failed (${name}); using static fallback only.`);
    return null;
  }
}

const items = await fetchFromDdb();
if (items === null) {
  fs.writeFileSync(OUT_FILE, JSON.stringify({ items: [] }, null, 2), 'utf8');
  console.log(`[opportunities-build] wrote empty manifest (fallback to static registry).`);
} else {
  fs.writeFileSync(OUT_FILE, JSON.stringify({ items }, null, 2), 'utf8');
  console.log(
    `[opportunities-build] fetched ${items.length} opportunity slugs from DynamoDB: ${items.map((i) => `${i.slug}(${i.status})`).join(', ')}`,
  );
}
