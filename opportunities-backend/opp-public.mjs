/**
 * Public opportunity API.
 *
 *   GET  /public/opportunities           → list published (status-based)
 *   GET  /public/opportunities/{slug}    → one opportunity, live state
 *   POST /public/opportunities/{slug}/apply  → submit an application
 *
 * Never returns draft/archived opportunities. Never exposes applicant
 * data, internalNotes, statusHistory, or any admin-only fields.
 *
 * Reliability properties (same shape as submissions-backend):
 *   - Honeypot: a hidden `hp` field. If set, 200 OK without a write.
 *   - Idempotency: client-provided `idempotencyKey` is the DDB pk;
 *     duplicate deliveries return the same id without re-notifying.
 *   - Size + length caps enforced before downstream work.
 *   - CORS pinned to the comma-separated ALLOWED_ORIGIN env var.
 *   - Rate limited at the API Gateway stage (10 req/s, burst 20).
 *   - Server-side status check — applications are rejected for any
 *     opportunity whose authoritative status is NOT in
 *     {open, limited, waitlist} (amendment §9 "server-side eligibility
 *     and availability validation").
 */

import { createHash, randomUUID } from 'node:crypto';
import { GetCommand, QueryCommand, PutCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';

import { ddb, TABLES, OPP_SK, oppPk, appPk } from './lib/ddb.mjs';
import { cors, reply } from './lib/cors.mjs';
import {
  MAX_BODY_BYTES,
  ALLOWED_OPP_STATUSES,
  APPLY_ENABLED_STATUSES,
  isHoneypot,
  sanitizeApplication,
  validateApplication,
  validateAnswersAgainstSchema,
  cleanSlug,
  cleanIdempotencyKey,
  cleanLocale,
} from './lib/validate.mjs';
import {
  sendApplicantConfirmation,
  sendInternalApplicationNotification,
} from './lib/notify.mjs';

const ssm = new SSMClient({});

// Container-scoped IP-hash salt cache so we don't SSM-fetch per request.
let cachedSalt = '';
let cachedSaltAt = 0;
async function ipHashSalt() {
  const now = Date.now();
  if (cachedSalt && now - cachedSaltAt < 60_000) return cachedSalt;
  const path = process.env.IP_HASH_SALT_SSM_PATH;
  if (!path) return '';
  try {
    const res = await ssm.send(
      new GetParameterCommand({ Name: path, WithDecryption: true }),
    );
    cachedSalt = (res.Parameter?.Value || '').trim();
    cachedSaltAt = now;
  } catch (e) {
    if (e?.name !== 'ParameterNotFound') {
      console.error('ip_salt_fetch_failed', e?.message || e);
    }
  }
  return cachedSalt;
}

function hashIp(ip, salt) {
  if (!ip || !salt) return undefined;
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

export async function handler(event) {
  const corsHeaders = cors(event);
  const method = event?.requestContext?.http?.method || 'GET';
  const rawPath = event?.rawPath || event?.requestContext?.http?.path || '';

  if (method === 'OPTIONS') {
    return { statusCode: 204, headers: corsHeaders, body: '' };
  }

  try {
    // /public/opportunities/{slug}/apply
    const applyMatch = rawPath.match(/^\/public\/opportunities\/([^/]+)\/apply\/?$/);
    if (method === 'POST' && applyMatch) {
      const slug = cleanSlug(decodeURIComponent(applyMatch[1]));
      if (!slug) return reply(400, { error: 'invalid_slug' }, corsHeaders);
      return handleApply(event, slug, corsHeaders);
    }

    // /public/opportunities/{slug}
    const detailMatch = rawPath.match(/^\/public\/opportunities\/([^/]+)\/?$/);
    if (method === 'GET' && detailMatch) {
      const slug = cleanSlug(decodeURIComponent(detailMatch[1]));
      if (!slug) return reply(400, { error: 'invalid_slug' }, corsHeaders);
      return handleDetail(slug, corsHeaders);
    }

    // /public/opportunities
    if (method === 'GET' && /^\/public\/opportunities\/?$/.test(rawPath)) {
      return handleList(corsHeaders);
    }

    // /public/partners  → published partners + community resources
    if (method === 'GET' && /^\/public\/partners\/?$/.test(rawPath)) {
      return handlePublicPartners(corsHeaders);
    }

    return reply(404, { error: 'unknown_endpoint' }, corsHeaders);
  } catch (e) {
    console.error('public_handler_error', e?.message || e);
    return reply(500, { error: 'internal' }, corsHeaders);
  }
}

// ─────────────────────────── GET /list ──────────────────────────────

async function handleList(corsHeaders) {
  // Query the status-updatedAt GSI across public statuses. Running a
  // separate Query per status is simpler than a Scan + filter and keeps
  // the item budget predictable.
  const items = [];
  for (const status of ['coming_soon', 'open', 'limited', 'waitlist', 'closed', 'expired']) {
    const res = await ddb.send(
      new QueryCommand({
        TableName: TABLES.opportunities,
        IndexName: 'status-updatedAt',
        KeyConditionExpression: '#s = :s',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':s': status },
        ScanIndexForward: false, // newest first
      }),
    );
    for (const it of res.Items || []) {
      items.push(publicOpportunityShape(it));
    }
  }
  return reply(200, { items }, corsHeaders);
}

// ─────────────────────────── GET /detail ────────────────────────────

async function handleDetail(slug, corsHeaders) {
  const res = await ddb.send(
    new QueryCommand({
      TableName: TABLES.opportunities,
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: { ':pk': oppPk(slug) },
    }),
  );
  const items = res.Items || [];
  const meta = items.find((i) => i.sk === OPP_SK.META);
  if (!meta || meta.status === 'draft' || meta.status === 'archived') {
    return reply(404, { error: 'not_found' }, corsHeaders);
  }
  const i18n = {};
  for (const it of items) {
    if (typeof it.sk === 'string' && it.sk.startsWith('I18N#')) {
      const loc = it.sk.slice(5);
      i18n[loc] = {
        title: it.title,
        summary: it.summary,
        // Note: we deliberately do NOT include detailedDescription or
        // eligibility in the live public read — those are baked into
        // the static page at build time. The live read is only for
        // state (status, counts, dates). Keeping the payload minimal
        // limits what a scraper or attacker could harvest at scale.
      };
    }
  }

  // Form schema (if present). This is what the dynamic
  // OpportunityApplicationForm renders, so the admin can add/remove
  // fields through the form-builder UI without a code change. Stripped
  // of the admin-only `updatedBy` audit field.
  const formRow = items.find((i) => i.sk === OPP_SK.FORM);
  const form = formRow && Array.isArray(formRow.fields)
    ? { fields: formRow.fields }
    : { fields: [] };

  return reply(200, { opportunity: publicOpportunityShape(meta), i18n, form }, corsHeaders);
}

/**
 * Projection of an opportunity record for public consumption. Strips
 * `internalNotes` and any admin-only fields. Only includes capacity
 * when it's meaningful.
 */
function publicOpportunityShape(meta) {
  const confirmed = Number(meta.confirmedPlacements || 0);
  const max = Number(meta.maxCapacity || 0);
  const remaining = max > 0 ? Math.max(0, max - confirmed) : null;
  return {
    slug: meta.pk?.slice(4), // strip "OPP#"
    status: ALLOWED_OPP_STATUSES.has(meta.status) ? meta.status : 'coming_soon',
    category: meta.category || 'other',
    providerId: meta.providerId,
    providerWebsite: meta.providerWebsite,
    serviceLocation: meta.serviceLocation,
    countiesServed: Array.isArray(meta.countiesServed) ? meta.countiesServed : [],
    languagesAvailable: Array.isArray(meta.languagesAvailable) ? meta.languagesAvailable : [],
    cost: meta.cost,
    capacityType: meta.capacityType,
    capacityMin: toNumberOrNull(meta.capacityMin),
    capacityMax: toNumberOrNull(meta.capacityMax),
    confirmedPlacements: confirmed,
    remainingAvailability: remaining,
    lastAvailabilityUpdate: meta.lastAvailabilityUpdate || meta.updatedAt,
    serviceStart: meta.serviceStart || null,
    serviceEnd: meta.serviceEnd || null,
  };
}

function toNumberOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// ───────────────────────── GET /public/partners ─────────────────────

/**
 * Public Partners + Community Resources directory. Returns every
 * published record from the partners table, grouped by `resourceType`:
 *   { partners: [...], resources: [...] }
 *
 * Strips admin-only fields (primaryContactEmail, primaryContactName,
 * internalNotes) and includes the localized shortDescription per
 * locale so the client can render in the active language without a
 * second round-trip.
 */
async function handlePublicPartners(corsHeaders) {
  const res = await ddb.send(new ScanCommand({ TableName: TABLES.partners }));
  const items = res.Items || [];
  const bySlug = new Map();
  for (const it of items) {
    const pk = typeof it.pk === 'string' ? it.pk : '';
    const sk = typeof it.sk === 'string' ? it.sk : '';
    if (!pk.startsWith('PARTNER#')) continue;
    const slug = pk.slice('PARTNER#'.length);
    if (!bySlug.has(slug)) bySlug.set(slug, { meta: null, i18n: {} });
    const bucket = bySlug.get(slug);
    if (sk === 'META') bucket.meta = it;
    else if (sk.startsWith('I18N#')) {
      const loc = sk.slice('I18N#'.length);
      if (loc === 'en' || loc === 'ru' || loc === 'es') {
        bucket.i18n[loc] = { shortDescription: it.shortDescription || '' };
      }
    }
  }

  const partners = [];
  const resources = [];
  for (const [slug, bucket] of bySlug) {
    const m = bucket.meta;
    if (!m) continue;
    if (!m.published) continue; // admin-only until explicitly published
    const publicShape = {
      id: slug,
      legalName: m.legalName || '',
      resourceType: m.resourceType === 'resource' ? 'resource' : 'partner',
      website: m.website || '',
      logoUrl: m.logoUrl || '',
      categories: Array.isArray(m.categories) ? m.categories : [],
      counties: Array.isArray(m.counties) ? m.counties : [],
      languages: Array.isArray(m.languages) ? m.languages : [],
      displayOrder: typeof m.displayOrder === 'number' ? m.displayOrder : 0,
      i18n: bucket.i18n,
    };
    if (publicShape.resourceType === 'resource') resources.push(publicShape);
    else partners.push(publicShape);
  }

  // Deterministic order so prebuild manifest + public API agree.
  const sort = (a, b) =>
    (a.displayOrder - b.displayOrder) || a.legalName.localeCompare(b.legalName);
  partners.sort(sort);
  resources.sort(sort);

  return reply(200, { partners, resources }, corsHeaders);
}

// ─────────────────────────── POST /apply ────────────────────────────

async function handleApply(event, slug, corsHeaders) {
  const raw = event.body || '{}';
  if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
    return reply(413, { error: 'payload_too_large' }, corsHeaders);
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return reply(400, { error: 'invalid_json' }, corsHeaders);
  }

  // Honeypot — silently accept, no DDB write, no notification.
  if (isHoneypot(payload)) {
    return reply(200, { id: 'accepted' }, corsHeaders);
  }

  // Server-authoritative status + existence check. The frontend cannot
  // persuade us to accept applications for an archived or draft
  // opportunity by sending a crafted payload.
  const metaRes = await ddb.send(
    new GetCommand({
      TableName: TABLES.opportunities,
      Key: { pk: oppPk(slug), sk: OPP_SK.META },
    }),
  );
  const meta = metaRes.Item;
  if (!meta) {
    return reply(404, { error: 'not_found' }, corsHeaders);
  }
  if (!APPLY_ENABLED_STATUSES.has(meta.status)) {
    return reply(409, { error: 'applications_disabled', status: meta.status }, corsHeaders);
  }
  // Deadline check — if the applicationDeadline is in the past, applications
  // are closed. serviceEnd closes service delivery but not applications (an
  // applicant might apply for a future cycle), so we honor applicationDeadline
  // separately.
  if (meta.applicationDeadline) {
    const deadline = Date.parse(meta.applicationDeadline);
    if (Number.isFinite(deadline) && deadline < Date.now()) {
      return reply(409, { error: 'application_deadline_passed' }, corsHeaders);
    }
  }

  const data = sanitizeApplication(payload);
  const err = validateApplication(data);
  if (err) return reply(400, { error: err }, corsHeaders);

  // Enforce the per-opportunity FORM schema against the submitted
  // answers. The admin UI advertises which fields are required and
  // their constraints; the backend is the authoritative gate so a
  // bypassed client can't submit a half-filled application.
  // Unknown fields in `answers` (keys not in the schema) are already
  // kept harmless by `sanitizeApplication`'s per-key cap and are
  // surfaced in the admin UI for review — they aren't a 400.
  const formRes = await ddb.send(
    new GetCommand({
      TableName: TABLES.opportunities,
      Key: { pk: oppPk(slug), sk: OPP_SK.FORM },
    }),
  );
  const formFields = Array.isArray(formRes.Item?.fields) ? formRes.Item.fields : [];
  const schemaErr = validateAnswersAgainstSchema(data.answers, formFields);
  if (schemaErr) return reply(400, { error: schemaErr }, corsHeaders);

  const idempotencyKey = cleanIdempotencyKey(payload.idempotencyKey) || randomUUID();
  const locale = cleanLocale(payload.locale) || 'en';
  const createdAt = new Date().toISOString();

  const sourceIp = (event?.requestContext?.http?.sourceIp || event?.headers?.['x-forwarded-for'] || '')
    .toString()
    .split(',')[0]
    .trim();
  const salt = await ipHashSalt();
  const ipHash = hashIp(sourceIp, salt);
  const userAgent = (event?.headers?.['user-agent'] || '').toString().slice(0, 300);

  try {
    await ddb.send(
      new PutCommand({
        TableName: TABLES.applications,
        Item: {
          pk: appPk(idempotencyKey),
          opportunitySlug: slug,
          createdAt,
          currentStatus: 'submitted',
          statusHistory: [
            { status: 'submitted', at: createdAt, byEmail: '(applicant)' },
          ],
          applicant: data.applicant,
          opportunityAnswers: data.answers,
          consents: { ...data.consents, at: createdAt },
          locale,
          ipHash,
          userAgent,
        },
        ConditionExpression: 'attribute_not_exists(pk)',
      }),
    );
  } catch (e) {
    if (e?.name === 'ConditionalCheckFailedException') {
      // Duplicate idempotency key — treat as success, don't re-notify.
      return reply(200, { id: idempotencyKey, duplicate: true }, corsHeaders);
    }
    console.error('application_put_failed', e?.message || e);
    return reply(500, { error: 'store_failed' }, corsHeaders);
  }

  // Best-effort notifications — awaited in parallel so they actually
  // run to completion before the Lambda returns (fire-and-forget after
  // handler return gets frozen by the Lambda runtime). Both sides are
  // wrapped in Promise.allSettled so a single SES failure can't fail
  // the application submission; individual errors are logged by the
  // helpers themselves.
  //
  // The amendment requires internal notification to contain only a
  // reference + admin link (never the payload) — the helpers in
  // lib/notify.mjs enforce that. The opportunity title for the
  // applicant confirmation is the provider-approved short title read
  // from the matching I18N#<loc> record; fallback is the slug.
  const title = await readOpportunityTitle(slug, locale).catch(() => null);
  await Promise.allSettled([
    sendInternalApplicationNotification({
      applicationId: idempotencyKey,
      opportunitySlug: slug,
    }),
    sendApplicantConfirmation({
      applicationId: idempotencyKey,
      toEmail: data.applicant.email,
      locale,
      opportunityTitle: title || slug,
    }),
  ]);

  return reply(200, { id: idempotencyKey }, corsHeaders);
}

async function readOpportunityTitle(slug, locale) {
  try {
    const res = await ddb.send(
      new GetCommand({
        TableName: TABLES.opportunities,
        Key: { pk: oppPk(slug), sk: OPP_SK.i18n(locale) },
      }),
    );
    return res.Item?.title || null;
  } catch {
    return null;
  }
}
