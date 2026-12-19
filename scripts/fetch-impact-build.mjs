#!/usr/bin/env node
/**
 * Build-time impact snapshot. Scans the relevant tables, computes the
 * aggregate figures, merges with admin-curated manual metrics, and
 * writes `lib/.generated/impact-live.json`.
 *
 * Public /impact page + homepage band read this manifest at render
 * time — no runtime Lambda scan per visitor.
 *
 * Privacy posture (spec §4):
 *  - Everything in the manifest is an aggregate count or an admin-
 *    attested figure. No beneficiary identifiers. No breakdowns small
 *    enough to re-identify an individual.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'lib', '.generated');
const OUT_FILE = path.join(OUT_DIR, 'impact-live.json');

fs.mkdirSync(OUT_DIR, { recursive: true });

async function ddbScan(client, Cmd, TableName, Filter = null) {
  const items = [];
  let lastKey;
  try {
    do {
      const input = { TableName, ExclusiveStartKey: lastKey };
      if (Filter) Object.assign(input, Filter);
      const res = await client.send(new Cmd(input));
      for (const it of res.Items || []) items.push(it);
      lastKey = res.LastEvaluatedKey;
    } while (lastKey);
    return items;
  } catch (e) {
    const name = e?.name || 'unknown';
    console.log(`[impact-build] scan ${TableName} failed (${name}); treating as empty.`);
    return [];
  }
}

async function compute() {
  let ddbModule;
  try {
    ddbModule = await import('@aws-sdk/client-dynamodb');
  } catch {
    console.log('[impact-build] @aws-sdk/client-dynamodb not available; empty manifest.');
    return null;
  }
  const { DynamoDBClient, ScanCommand } = ddbModule;
  const region = process.env.AWS_REGION || 'us-east-1';
  const client = new DynamoDBClient({ region });

  const oppsTable = process.env.OPPORTUNITIES_TABLE || 'bsusa-opportunities-prod';
  const appsTable = process.env.APPLICATIONS_TABLE || 'bsusa-opp-applications-prod';
  const partnersTable = process.env.PARTNERS_TABLE || 'bsusa-partners-prod';
  const impactTable = process.env.IMPACT_METRICS_TABLE || 'bsusa-impact-metrics-prod';

  const [opps, apps, partners, manualAll] = await Promise.all([
    ddbScan(client, ScanCommand, oppsTable, {
      FilterExpression: 'sk = :meta',
      ExpressionAttributeValues: { ':meta': { S: 'META' } },
    }),
    ddbScan(client, ScanCommand, appsTable),
    ddbScan(client, ScanCommand, partnersTable, {
      FilterExpression: 'sk = :meta',
      ExpressionAttributeValues: { ':meta': { S: 'META' } },
    }),
    ddbScan(client, ScanCommand, impactTable),
  ]);

  const activeStatuses = new Set(['open', 'limited', 'waitlist']);
  const referralStatuses = new Set([
    'referred_to_partner',
    'assessment_scheduled',
    'placement_confirmed',
    'service_in_progress',
    'completed',
  ]);
  // Audit §2: "supported" requires actual assistance delivered, not
  // just a referral. Threshold = placement_confirmed or later.
  const assistanceDeliveredStatuses = new Set([
    'placement_confirmed',
    'service_in_progress',
    'completed',
  ]);

  const statusOf = (it) => it.status?.S || '';
  const appStatus = (it) => it.currentStatus?.S || '';
  // Audit §1: isSynthetic=true rows are excluded from every aggregate.
  const notSynthetic = (it) => it.isSynthetic?.BOOL !== true;

  const liveApps = apps.filter(notSynthetic);
  const liveOpps = opps.filter(notSynthetic);
  const livePartners = partners.filter(notSynthetic);

  const computed = {
    applicationsReceived: liveApps.length,
    uniqueFamiliesSupported: liveApps.filter((a) => assistanceDeliveredStatuses.has(appStatus(a))).length,
    referralsMade: liveApps.filter((a) => referralStatuses.has(appStatus(a))).length,
    placementsConfirmed: liveApps.filter((a) => appStatus(a) === 'placement_confirmed').length,
    completedAssistance: liveApps.filter((a) => appStatus(a) === 'completed').length,
    activeOpportunities: liveOpps.filter((o) => activeStatuses.has(statusOf(o))).length,
    activePartners: livePartners.filter((p) => p.published?.BOOL === true && (p.resourceType?.S || 'partner') === 'partner').length,
  };

  // Manual metrics — keep only publicVisible, group META + I18N by slug.
  const bySlug = new Map();
  for (const it of manualAll) {
    const pk = it.pk?.S || '';
    const sk = it.sk?.S || '';
    if (!pk.startsWith('METRIC#')) continue;
    const slug = pk.slice('METRIC#'.length);
    if (!bySlug.has(slug)) bySlug.set(slug, { meta: null, i18n: {} });
    const bucket = bySlug.get(slug);
    if (sk === 'META') bucket.meta = it;
    else if (sk.startsWith('I18N#')) {
      const loc = sk.slice('I18N#'.length);
      if (loc === 'en' || loc === 'ru' || loc === 'es') {
        bucket.i18n[loc] = {
          label: it.label?.S || '',
          context: it.context?.S || '',
        };
      }
    }
  }

  const manual = [];
  for (const [slug, bucket] of bySlug) {
    const m = bucket.meta;
    if (!m) continue;
    if (m.publicVisible?.BOOL !== true) continue;
    if (m.isSynthetic?.BOOL === true) continue; // audit §1
    const value = m.value?.N !== undefined ? Number(m.value.N) : (m.value?.S || null);
    manual.push({
      slug,
      value,
      unit: m.unit?.S || '',
      source: m.source?.S || '',
      reportingPeriodStart: m.reportingPeriodStart?.S || null,
      reportingPeriodEnd: m.reportingPeriodEnd?.S || null,
      verifiedAt: m.verifiedAt?.S || null,
      displayOrder: m.displayOrder?.N ? Number(m.displayOrder.N) : 0,
      i18n: bucket.i18n,
    });
    // internalExplanation + attestedBy are deliberately omitted — those
    // are admin-only. The displayed "source" is the public attribution.
  }
  manual.sort((a, b) => a.displayOrder - b.displayOrder);

  return {
    computed,
    manual,
    computedAt: new Date().toISOString(),
  };
}

const snapshot = await compute();
if (!snapshot) {
  fs.writeFileSync(
    OUT_FILE,
    JSON.stringify({ computed: null, manual: [], computedAt: new Date().toISOString() }, null, 2),
    'utf8',
  );
  console.log('[impact-build] wrote empty manifest.');
} else {
  fs.writeFileSync(OUT_FILE, JSON.stringify(snapshot, null, 2), 'utf8');
  const sums = Object.entries(snapshot.computed).map(([k, v]) => `${k}=${v}`).join(' ');
  console.log(`[impact-build] wrote manifest. computed: ${sums}; manual public: ${snapshot.manual.length}.`);
}
