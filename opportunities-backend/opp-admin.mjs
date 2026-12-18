/**
 * Admin API for /admin/opportunities, /admin/applications, /admin/partners,
 * /admin/audit.
 *
 * Every route is behind the Google-OIDC authorizer at the API Gateway
 * layer; by the time this handler runs, `event.requestContext.authorizer.
 * lambda.actorEmail` is set to the verified admin email. The handler
 * writes an audit record for every state-changing call.
 *
 * Placement confirm/cancel use `TransactWriteItems` via
 * [lib/placement.mjs](./lib/placement.mjs) so capacity and application
 * status move atomically.
 *
 * The admin API is deliberately scoped to Phase 1 operations:
 *   - Opportunities: list / get / create / patch / publish / unpublish / archive
 *   - Applications: list / get / status / notes / placements / refer
 *   - Partners: list / patch (minimal — PR-E adds create/delete)
 *   - Audit: list
 *
 * Reading admin data is routed through this Lambda rather than public —
 * the public read endpoint strips all admin-only fields (internalNotes,
 * statusHistory, applicant payload) so even an authorized admin cannot
 * accidentally see raw applicant data via a public URL.
 */

import { randomUUID } from 'node:crypto';
import {
  GetCommand,
  QueryCommand,
  PutCommand,
  UpdateCommand,
  ScanCommand,
} from '@aws-sdk/lib-dynamodb';

import {
  ddb,
  TABLES,
  OPP_SK,
  oppPk,
  partnerPk,
} from './lib/ddb.mjs';
import { cors, reply } from './lib/cors.mjs';
import { writeAudit } from './lib/audit.mjs';
import {
  confirmPlacement,
  cancelPlacement,
  setApplicationStatus,
} from './lib/placement.mjs';
import {
  ALLOWED_OPP_STATUSES,
  ALLOWED_APP_STATUSES,
  cleanSlug,
  str,
  bool,
  EMAIL_RE,
} from './lib/validate.mjs';

export async function handler(event) {
  const corsHeaders = cors(event);
  const method = event?.requestContext?.http?.method || 'GET';
  const path = event?.rawPath || '';
  const actorEmail = event?.requestContext?.authorizer?.lambda?.actorEmail || '';
  const sourceIp = event?.requestContext?.http?.sourceIp || '';

  if (method === 'OPTIONS') {
    return { statusCode: 204, headers: corsHeaders, body: '' };
  }
  if (!actorEmail) {
    // Defense in depth — API Gateway should have rejected already.
    return reply(401, { error: 'unauthorized' }, corsHeaders);
  }

  const ctx = { actorEmail, sourceIp, corsHeaders };
  const body = parseBody(event);

  try {
    // Dispatch. Order matters: more-specific patterns first.
    const r = await route(method, path, body, ctx);
    return r;
  } catch (e) {
    console.error('admin_handler_error', e?.message || e, path);
    await writeAudit({
      actorEmail,
      action: `${method} ${path}`,
      resourceType: 'unknown',
      resourceId: '',
      outcome: 'failure',
      errorCode: e?.name || 'error',
      sourceIp,
    });
    return reply(500, { error: 'internal' }, corsHeaders);
  }
}

function parseBody(event) {
  const raw = event?.body || '';
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function route(method, path, body, ctx) {
  // /admin/applications/{id}/placements/confirm
  let m = path.match(/^\/admin\/applications\/([^/]+)\/placements\/confirm\/?$/);
  if (method === 'POST' && m) return handlePlacementConfirm(m[1], body, ctx);

  m = path.match(/^\/admin\/applications\/([^/]+)\/placements\/cancel\/?$/);
  if (method === 'POST' && m) return handlePlacementCancel(m[1], body, ctx);

  m = path.match(/^\/admin\/applications\/([^/]+)\/status\/?$/);
  if (method === 'PATCH' && m) return handleStatusUpdate(m[1], body, ctx);

  m = path.match(/^\/admin\/applications\/([^/]+)\/notes\/?$/);
  if (method === 'POST' && m) return handleAddNote(m[1], body, ctx);

  m = path.match(/^\/admin\/applications\/([^/]+)\/refer\/?$/);
  if (method === 'POST' && m) return handleRefer(m[1], body, ctx);

  m = path.match(/^\/admin\/applications\/([^/]+)\/?$/);
  if (method === 'GET' && m) return handleApplicationGet(m[1], ctx);

  if (method === 'GET' && /^\/admin\/applications\/?$/.test(path)) {
    return handleApplicationsList(ctx);
  }
  if (method === 'POST' && /^\/admin\/applications\/?$/.test(path)) {
    return handleApplicationCreate(body, ctx);
  }

  // /admin/opportunities/{slug}/...
  m = path.match(/^\/admin\/opportunities\/([^/]+)\/(publish|unpublish|archive)\/?$/);
  if (method === 'POST' && m) return handleOpportunityStatus(m[1], m[2], body, ctx);

  m = path.match(/^\/admin\/opportunities\/([^/]+)\/?$/);
  if (method === 'GET' && m) return handleOpportunityGet(m[1], ctx);
  if (method === 'PATCH' && m) return handleOpportunityPatch(m[1], body, ctx);

  if (method === 'GET' && /^\/admin\/opportunities\/?$/.test(path)) {
    return handleOpportunitiesList(ctx);
  }
  if (method === 'POST' && /^\/admin\/opportunities\/?$/.test(path)) {
    return handleOpportunityCreate(body, ctx);
  }

  // /admin/partners
  m = path.match(/^\/admin\/partners\/([^/]+)\/?$/);
  if (method === 'PATCH' && m) return handlePartnerPatch(m[1], body, ctx);
  if (method === 'GET' && m) return handlePartnerGet(m[1], ctx);
  if (method === 'GET' && /^\/admin\/partners\/?$/.test(path)) {
    return handlePartnersList(ctx);
  }

  // /admin/audit
  if (method === 'GET' && /^\/admin\/audit\/?$/.test(path)) {
    return handleAuditList(ctx);
  }

  return reply(404, { error: 'unknown_endpoint' }, ctx.corsHeaders);
}

// ─────────────────────── opportunities handlers ────────────────────

async function handleOpportunitiesList(ctx) {
  // Scan — small table (few rows), simple; admin dashboards won't hammer this.
  const res = await ddb.send(
    new ScanCommand({
      TableName: TABLES.opportunities,
      FilterExpression: 'sk = :meta',
      ExpressionAttributeValues: { ':meta': OPP_SK.META },
    }),
  );
  return reply(200, { items: res.Items || [] }, ctx.corsHeaders);
}

async function handleOpportunityGet(slug, ctx) {
  const s = cleanSlug(slug);
  if (!s) return reply(400, { error: 'invalid_slug' }, ctx.corsHeaders);
  const res = await ddb.send(
    new QueryCommand({
      TableName: TABLES.opportunities,
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: { ':pk': oppPk(s) },
    }),
  );
  if (!res.Items || res.Items.length === 0) {
    return reply(404, { error: 'not_found' }, ctx.corsHeaders);
  }
  return reply(200, { items: res.Items }, ctx.corsHeaders);
}

async function handleOpportunityCreate(body, ctx) {
  if (!body) return reply(400, { error: 'invalid_json' }, ctx.corsHeaders);
  const slug = cleanSlug(body.slug);
  if (!slug) return reply(400, { error: 'invalid_slug' }, ctx.corsHeaders);
  const now = new Date().toISOString();

  const meta = {
    pk: oppPk(slug),
    sk: OPP_SK.META,
    status: ALLOWED_OPP_STATUSES.has(body.status) ? body.status : 'draft',
    category: str(body.category, 40) || 'other',
    providerId: str(body.providerId, 80),
    providerWebsite: str(body.providerWebsite, 300),
    serviceLocation: str(body.serviceLocation, 300),
    countiesServed: Array.isArray(body.countiesServed) ? body.countiesServed.filter((x) => typeof x === 'string').map((x) => x.slice(0, 40)) : [],
    languagesAvailable: Array.isArray(body.languagesAvailable) ? body.languagesAvailable.filter((x) => /^[a-z]{2}$/.test(x)) : [],
    cost: str(body.cost, 40),
    capacityType: str(body.capacityType, 20) || 'unknown',
    capacityMin: numberOrNull(body.capacityMin),
    capacityMax: numberOrNull(body.capacityMax),
    maxCapacity: numberOrNull(body.maxCapacity), // authoritative cap used by TransactWriteItems
    confirmedPlacements: 0,
    serviceStart: str(body.serviceStart, 20) || null,
    serviceEnd: str(body.serviceEnd, 20) || null,
    applicationDeadline: str(body.applicationDeadline, 30) || null,
    internalNotes: '',
    createdAt: now,
    updatedAt: now,
    lastAvailabilityUpdate: now,
  };

  try {
    await ddb.send(
      new PutCommand({
        TableName: TABLES.opportunities,
        Item: meta,
        ConditionExpression: 'attribute_not_exists(pk)',
      }),
    );
  } catch (e) {
    if (e?.name === 'ConditionalCheckFailedException') {
      return reply(409, { error: 'slug_exists' }, ctx.corsHeaders);
    }
    throw e;
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'opportunity_create',
    resourceType: 'opportunity',
    resourceId: slug,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  return reply(201, { slug, item: meta }, ctx.corsHeaders);
}

async function handleOpportunityPatch(slug, body, ctx) {
  const s = cleanSlug(slug);
  if (!s) return reply(400, { error: 'invalid_slug' }, ctx.corsHeaders);
  if (!body) return reply(400, { error: 'invalid_json' }, ctx.corsHeaders);

  // Patch two kinds of records:
  //   - META: shared / operational fields
  //   - I18N#<loc>: localized content
  // Operator sends { meta: {...}, i18n: { en: {...}, ru: {...} } }.
  const now = new Date().toISOString();
  const metaPatch = body.meta || null;
  const i18n = body.i18n && typeof body.i18n === 'object' ? body.i18n : null;

  if (metaPatch) {
    const sets = ['updatedAt = :now'];
    const values = { ':now': now };
    const names = {};
    for (const [k, v] of Object.entries(metaPatch)) {
      if (!/^[a-zA-Z0-9_]+$/.test(k)) continue;
      if (k === 'pk' || k === 'sk' || k === 'confirmedPlacements') continue; // immutable or transaction-managed
      if (k === 'status' && !ALLOWED_OPP_STATUSES.has(v)) continue;
      sets.push(`#${k} = :${k}`);
      names[`#${k}`] = k;
      values[`:${k}`] = v;
    }
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.opportunities,
        Key: { pk: oppPk(s), sk: OPP_SK.META },
        UpdateExpression: `SET ${sets.join(', ')}`,
        ExpressionAttributeNames: Object.keys(names).length ? names : undefined,
        ExpressionAttributeValues: values,
        ConditionExpression: 'attribute_exists(pk)',
      }),
    );
  }

  if (i18n) {
    for (const [loc, fields] of Object.entries(i18n)) {
      if (!/^(en|ru|es)$/.test(loc)) continue;
      if (!fields || typeof fields !== 'object') continue;
      const sets = ['updatedAt = :now'];
      const values = { ':now': now };
      const names = {};
      for (const [k, v] of Object.entries(fields)) {
        if (!/^[a-zA-Z0-9_]+$/.test(k)) continue;
        sets.push(`#${k} = :${k}`);
        names[`#${k}`] = k;
        values[`:${k}`] = typeof v === 'string' ? v.slice(0, 5000) : v;
      }
      await ddb.send(
        new PutCommand({
          TableName: TABLES.opportunities,
          Item: {
            pk: oppPk(s),
            sk: OPP_SK.i18n(loc),
            ...fields,
            updatedAt: now,
          },
        }),
      );
    }
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'opportunity_patch',
    resourceType: 'opportunity',
    resourceId: s,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  return reply(200, { ok: true }, ctx.corsHeaders);
}

async function handleOpportunityStatus(slug, verb, body, ctx) {
  const s = cleanSlug(slug);
  if (!s) return reply(400, { error: 'invalid_slug' }, ctx.corsHeaders);

  let targetStatus;
  if (verb === 'publish') {
    targetStatus = str(body?.status, 20);
    if (!['open', 'limited', 'waitlist', 'coming_soon'].includes(targetStatus)) {
      targetStatus = 'open';
    }
  } else if (verb === 'unpublish') {
    targetStatus = 'draft';
  } else if (verb === 'archive') {
    targetStatus = 'archived';
  } else {
    return reply(400, { error: 'invalid_verb' }, ctx.corsHeaders);
  }

  const now = new Date().toISOString();
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.opportunities,
        Key: { pk: oppPk(s), sk: OPP_SK.META },
        UpdateExpression: 'SET #s = :s, updatedAt = :now',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':s': targetStatus, ':now': now },
        ConditionExpression: 'attribute_exists(pk)',
      }),
    );
  } catch (e) {
    if (e?.name === 'ConditionalCheckFailedException') {
      return reply(404, { error: 'not_found' }, ctx.corsHeaders);
    }
    throw e;
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: `opportunity_${verb}`,
    resourceType: 'opportunity',
    resourceId: s,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  // The admin UI (PR-D) is responsible for triggering the rebuild and
  // for unpublish/archive scenarios also running the S3 object delete +
  // CloudFront invalidation. The Lambda could trigger those directly via
  // a `repository_dispatch` GitHub call, but keeping that in the UI
  // layer lets the admin SEE the publish state (publishing / published
  // / publication_failed) in realtime without extra ops.
  return reply(200, { ok: true, status: targetStatus }, ctx.corsHeaders);
}

// ───────────────────────── applications handlers ─────────────────────

/**
 * Admin-created application. For beneficiaries who contacted the
 * foundation outside the public form (phone, email, in person) — the
 * admin enters their details on the applicant's behalf.
 *
 * Differences from public submission:
 *  - No honeypot (admin is already authenticated).
 *  - Consents are attested by the admin, with a `source: admin-attestation`
 *    marker and the admin's email captured.
 *  - idempotencyKey is server-generated (admin UI doesn't retry).
 *  - `createdByAdmin: true` flag on the record so admin lists can
 *    distinguish self-service applications from admin-entered ones.
 *  - Optional `markAsPreexisting: true` flag that short-circuits
 *    directly into `placement_confirmed` status WITHOUT touching the
 *    opportunity's capacity counter. Use case: the one family already
 *    receiving SwimRight services who predates the public catalog.
 */
async function handleApplicationCreate(body, ctx) {
  if (!body) return reply(400, { error: 'invalid_json' }, ctx.corsHeaders);
  const slug = cleanSlug(body.opportunitySlug);
  if (!slug) return reply(400, { error: 'invalid_slug' }, ctx.corsHeaders);

  const applicant = {
    parentFirstName: str(body.parentFirstName, 80),
    parentLastName: str(body.parentLastName, 80),
    email: str(body.email, 254),
    phone: str(body.phone, 40),
    preferredLanguage: str(body.preferredLanguage, 40),
    county: str(body.county, 80),
    zip: str(body.zip, 10),
  };
  if (!applicant.parentFirstName || !applicant.parentLastName) {
    return reply(400, { error: 'missing_name' }, ctx.corsHeaders);
  }
  // Admin-created applications accept any valid-looking email; admin
  // may be entering a family's contact.
  if (applicant.email && !EMAIL_RE.test(applicant.email)) {
    return reply(400, { error: 'invalid_email' }, ctx.corsHeaders);
  }

  // Confirm the opportunity exists. We allow admin-create against ANY
  // status (including draft) so admins can backfill — the public gate
  // for draft/archived is just about NEW self-service submissions.
  const oppRes = await ddb.send(
    new GetCommand({
      TableName: TABLES.opportunities,
      Key: { pk: oppPk(slug), sk: OPP_SK.META },
    }),
  );
  if (!oppRes.Item) return reply(404, { error: 'opportunity_missing' }, ctx.corsHeaders);

  const markAsPreexisting = body.markAsPreexisting === true;
  const now = new Date().toISOString();
  const idempotencyKey = randomUUID();

  const answers = {};
  const rawAnswers = body.opportunityAnswers;
  if (rawAnswers && typeof rawAnswers === 'object' && !Array.isArray(rawAnswers)) {
    for (const [k, v] of Object.entries(rawAnswers)) {
      if (!/^[a-zA-Z0-9_]+$/.test(k) || k.length > 40) continue;
      if (typeof v === 'string') answers[k] = v.slice(0, 500);
      else if (typeof v === 'number' && Number.isFinite(v)) answers[k] = v;
      else if (typeof v === 'boolean') answers[k] = v;
    }
  }

  // Amendment-4: admins can enter a pre-existing beneficiary at any
  // early-workflow status (referred_to_partner or assessment_scheduled)
  // when the family has been referred but placement hasn't been
  // confirmed yet. We validate against a small whitelist — the full
  // workflow progression still goes through the dedicated placement
  // endpoints so capacity invariants always hold.
  const ALLOWED_INITIAL_STATUSES_PREEXISTING = new Set([
    'referred_to_partner',
    'assessment_scheduled',
    'placement_confirmed',
  ]);
  let initialStatus;
  if (markAsPreexisting) {
    const requested = str(body.initialStatus, 40) || 'referred_to_partner';
    initialStatus = ALLOWED_INITIAL_STATUSES_PREEXISTING.has(requested)
      ? requested
      : 'referred_to_partner';
  } else {
    initialStatus = 'submitted';
  }

  const historyNote = body.note ? str(body.note, 500) : undefined;
  const initialHistory = markAsPreexisting
    ? [
        {
          status: 'submitted',
          at: now,
          byEmail: ctx.actorEmail,
          note: 'admin-entered (pre-existing beneficiary)',
          source: 'admin-attestation',
        },
        {
          status: initialStatus,
          at: now,
          byEmail: ctx.actorEmail,
          note: historyNote,
          preexistingPlacement: true,
          source: 'admin-attestation',
        },
      ]
    : [
        {
          status: 'submitted',
          at: now,
          byEmail: ctx.actorEmail,
          source: 'admin-attestation',
          note: historyNote,
        },
      ];

  const item = {
    pk: `APP#${idempotencyKey}`,
    opportunitySlug: slug,
    createdAt: now,
    currentStatus: initialStatus,
    statusHistory: initialHistory,
    applicant,
    opportunityAnswers: answers,
    consents: {
      privacy: true,
      contactByFoundation: true,
      shareWithProvider: body.consentShareWithProvider === true,
      at: now,
      source: 'admin-attestation',
      attestedByAdmin: ctx.actorEmail,
    },
    locale: str(body.locale, 4) || 'en',
    createdByAdmin: true,
    createdByAdminEmail: ctx.actorEmail,
    // `preexistingPlacement: true` is STICKY. Any later
    // placement_confirm on this application auto-forces
    // skipCapacityIncrement (see handlePlacementConfirm) so a future
    // admin cannot accidentally consume one of the "2–3 additional
    // families" slots when confirming the pre-existing family's
    // actual lesson commencement.
    preexistingPlacement: markAsPreexisting,
    // placementConfirmedAt is set only when the record actually lands
    // in placement_confirmed status at creation time.
    placementConfirmedAt: initialStatus === 'placement_confirmed' ? now : undefined,
  };

  try {
    await ddb.send(
      new PutCommand({
        TableName: TABLES.applications,
        Item: item,
        ConditionExpression: 'attribute_not_exists(pk)',
      }),
    );
  } catch (e) {
    console.error('admin_application_create_failed', e?.message || e);
    return reply(500, { error: 'store_failed' }, ctx.corsHeaders);
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: markAsPreexisting
      ? 'application_create_admin_preexisting'
      : 'application_create_admin',
    resourceType: 'application',
    resourceId: idempotencyKey,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  return reply(
    201,
    { id: idempotencyKey, preexisting: markAsPreexisting, status: initialStatus },
    ctx.corsHeaders,
  );
}

async function handleApplicationsList(ctx) {
  // Phase 1 scale (handful of rows per week) makes Scan acceptable.
  // The two GSIs (opportunity-createdAt, status-createdAt) are provisioned
  // in CFN so PR-D's admin UI can add filtered listing without a schema
  // change.
  const res = await ddb.send(
    new ScanCommand({ TableName: TABLES.applications }),
  );
  return reply(200, { items: res.Items || [] }, ctx.corsHeaders);
}

async function handleApplicationGet(id, ctx) {
  const res = await ddb.send(
    new GetCommand({
      TableName: TABLES.applications,
      Key: { pk: `APP#${id}` },
    }),
  );
  if (!res.Item) return reply(404, { error: 'not_found' }, ctx.corsHeaders);
  return reply(200, { item: res.Item }, ctx.corsHeaders);
}

async function handleStatusUpdate(id, body, ctx) {
  const toStatus = str(body?.status, 40);
  const fromStatus = str(body?.fromStatus, 40);
  const note = str(body?.note, 500);
  if (!ALLOWED_APP_STATUSES.includes(toStatus)) {
    return reply(400, { error: 'invalid_status' }, ctx.corsHeaders);
  }
  if (!ALLOWED_APP_STATUSES.includes(fromStatus)) {
    return reply(400, { error: 'invalid_from_status' }, ctx.corsHeaders);
  }
  const result = await setApplicationStatus({
    applicationId: id,
    fromStatus,
    toStatus,
    actorEmail: ctx.actorEmail,
    note,
  });
  if (!result.ok) {
    return reply(409, { error: result.error }, ctx.corsHeaders);
  }
  return reply(200, { ok: true }, ctx.corsHeaders);
}

async function handlePlacementConfirm(id, body, ctx) {
  // Load the application + opportunity to resolve slug + maxCapacity.
  const appRes = await ddb.send(
    new GetCommand({ TableName: TABLES.applications, Key: { pk: `APP#${id}` } }),
  );
  if (!appRes.Item) return reply(404, { error: 'not_found' }, ctx.corsHeaders);
  const slug = appRes.Item.opportunitySlug;
  if (!slug) return reply(409, { error: 'application_missing_slug' }, ctx.corsHeaders);

  // Amendment-4 "sticky preexisting" rule: once an application is
  // marked preexistingPlacement=true (at admin-create time), ALL future
  // placement_confirm operations on it skip the capacity counter —
  // even if the admin omits `skipCapacityIncrement` from the request.
  // This protects the announced capacity from accidental consumption
  // if a different admin confirms the placement later without
  // remembering the pre-existing context.
  const clientWantsSkip = body?.skipCapacityIncrement === true;
  const recordIsPreexisting = appRes.Item.preexistingPlacement === true;
  const skipCapacityIncrement = clientWantsSkip || recordIsPreexisting;

  const oppRes = await ddb.send(
    new GetCommand({
      TableName: TABLES.opportunities,
      Key: { pk: oppPk(slug), sk: OPP_SK.META },
    }),
  );
  if (!oppRes.Item) return reply(409, { error: 'opportunity_missing' }, ctx.corsHeaders);
  // maxCapacity is only required when we're actually touching the
  // counter. Preexisting-placement confirms (used for families who
  // existed before the opportunity catalog) don't touch it, so we
  // relax the gate for that path.
  const maxCapacity = numberOrNull(oppRes.Item.maxCapacity);
  if (!skipCapacityIncrement && (maxCapacity === null || maxCapacity <= 0)) {
    return reply(409, { error: 'max_capacity_not_set' }, ctx.corsHeaders);
  }

  const result = await confirmPlacement({
    applicationId: id,
    opportunitySlug: slug,
    maxCapacity: maxCapacity || 0,
    actorEmail: ctx.actorEmail,
    note: str(body?.note, 500),
    skipCapacityIncrement,
  });

  if (!result.ok) {
    return reply(409, { error: result.error }, ctx.corsHeaders);
  }
  return reply(200, { ok: true, preexisting: skipCapacityIncrement }, ctx.corsHeaders);
}

async function handlePlacementCancel(id, body, ctx) {
  const appRes = await ddb.send(
    new GetCommand({ TableName: TABLES.applications, Key: { pk: `APP#${id}` } }),
  );
  if (!appRes.Item) return reply(404, { error: 'not_found' }, ctx.corsHeaders);
  const slug = appRes.Item.opportunitySlug;
  if (!slug) return reply(409, { error: 'application_missing_slug' }, ctx.corsHeaders);

  // After cancellation the application returns to one of the pre-placement
  // statuses — operator selects which. Default is `declined`.
  let newStatus = str(body?.newStatus, 40);
  if (!ALLOWED_APP_STATUSES.includes(newStatus)) newStatus = 'declined';

  // Mirror the confirm-path flag so cancel of a preexisting-placement
  // doesn't erroneously restore an announced-capacity slot.
  const wasPreexisting = appRes.Item.preexistingPlacement === true;

  const result = await cancelPlacement({
    applicationId: id,
    opportunitySlug: slug,
    newStatus,
    actorEmail: ctx.actorEmail,
    note: str(body?.note, 500),
    wasPreexisting,
  });

  if (!result.ok) {
    return reply(409, { error: result.error }, ctx.corsHeaders);
  }
  return reply(200, { ok: true, wasPreexisting }, ctx.corsHeaders);
}

async function handleAddNote(id, body, ctx) {
  const note = str(body?.note, 2000);
  if (!note) return reply(400, { error: 'empty_note' }, ctx.corsHeaders);
  const now = new Date().toISOString();
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.applications,
        Key: { pk: `APP#${id}` },
        UpdateExpression:
          'SET internalNotes = list_append(if_not_exists(internalNotes, :empty), :entry)',
        ConditionExpression: 'attribute_exists(pk)',
        ExpressionAttributeValues: {
          ':empty': [],
          ':entry': [{ at: now, byEmail: ctx.actorEmail, note }],
        },
      }),
    );
  } catch (e) {
    if (e?.name === 'ConditionalCheckFailedException') {
      return reply(404, { error: 'not_found' }, ctx.corsHeaders);
    }
    throw e;
  }
  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'application_note_add',
    resourceType: 'application',
    resourceId: id,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });
  return reply(200, { ok: true }, ctx.corsHeaders);
}

async function handleRefer(id, body, ctx) {
  // Load the application and verify consent.shareWithProvider === true.
  // Mark status=referred_to_partner. Does NOT send the applicant payload
  // anywhere — the admin UI (PR-D) presents a separate "Email provider"
  // button that composes the referral email contents client-side and
  // the admin SENDS it manually, using the authorized mail client. The
  // backend records the intent, not the content.
  const appRes = await ddb.send(
    new GetCommand({ TableName: TABLES.applications, Key: { pk: `APP#${id}` } }),
  );
  if (!appRes.Item) return reply(404, { error: 'not_found' }, ctx.corsHeaders);
  if (appRes.Item.consents?.shareWithProvider !== true) {
    return reply(409, { error: 'consent_not_granted' }, ctx.corsHeaders);
  }

  const result = await setApplicationStatus({
    applicationId: id,
    fromStatus: appRes.Item.currentStatus,
    toStatus: 'referred_to_partner',
    actorEmail: ctx.actorEmail,
    note: str(body?.note, 500),
  });
  if (!result.ok) return reply(409, { error: result.error }, ctx.corsHeaders);
  return reply(200, { ok: true }, ctx.corsHeaders);
}

// ────────────────────────── partners handlers ──────────────────────

async function handlePartnersList(ctx) {
  const res = await ddb.send(
    new ScanCommand({
      TableName: TABLES.partners,
      FilterExpression: 'sk = :meta',
      ExpressionAttributeValues: { ':meta': OPP_SK.META },
    }),
  );
  return reply(200, { items: res.Items || [] }, ctx.corsHeaders);
}

async function handlePartnerGet(id, ctx) {
  const res = await ddb.send(
    new QueryCommand({
      TableName: TABLES.partners,
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: { ':pk': partnerPk(id) },
    }),
  );
  if (!res.Items || res.Items.length === 0) {
    return reply(404, { error: 'not_found' }, ctx.corsHeaders);
  }
  return reply(200, { items: res.Items }, ctx.corsHeaders);
}

async function handlePartnerPatch(id, body, ctx) {
  if (!body) return reply(400, { error: 'invalid_json' }, ctx.corsHeaders);
  const sets = ['updatedAt = :now'];
  const values = { ':now': new Date().toISOString() };
  const names = {};
  const allowedFields = new Set([
    'legalName',
    'primaryContactEmail',
    'primaryContactName',
    'website',
    'partnershipStatus',
    'categories',
    'counties',
    'languages',
    'published',
    'displayOrder',
  ]);
  for (const [k, v] of Object.entries(body)) {
    if (!allowedFields.has(k)) continue;
    sets.push(`#${k} = :${k}`);
    names[`#${k}`] = k;
    values[`:${k}`] = v;
  }
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.partners,
        Key: { pk: partnerPk(id), sk: OPP_SK.META },
        UpdateExpression: `SET ${sets.join(', ')}`,
        ExpressionAttributeNames: Object.keys(names).length ? names : undefined,
        ExpressionAttributeValues: values,
        ConditionExpression: 'attribute_exists(pk)',
      }),
    );
  } catch (e) {
    if (e?.name === 'ConditionalCheckFailedException') {
      return reply(404, { error: 'not_found' }, ctx.corsHeaders);
    }
    throw e;
  }
  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'partner_patch',
    resourceType: 'partner',
    resourceId: id,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });
  return reply(200, { ok: true }, ctx.corsHeaders);
}

// ────────────────────────── audit handler ──────────────────────────

async function handleAuditList(ctx) {
  // Default to today + yesterday. The admin UI (PR-D) will add a date
  // range picker.
  const items = [];
  const now = new Date();
  for (let i = 0; i < 2; i++) {
    const d = new Date(now.getTime() - i * 86400_000);
    const day = d.toISOString().slice(0, 10);
    const res = await ddb.send(
      new QueryCommand({
        TableName: TABLES.adminAudit,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': `AUDIT#${day}` },
        ScanIndexForward: false,
      }),
    );
    for (const it of res.Items || []) items.push(it);
  }
  return reply(200, { items }, ctx.corsHeaders);
}

// ────────────────────────── helpers ────────────────────────────────

function numberOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
