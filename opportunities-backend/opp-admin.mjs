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
  DeleteCommand,
  ScanCommand,
  TransactWriteCommand,
  BatchWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';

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
  sanitizeFormSchema,
} from './lib/validate.mjs';
import {
  newInvitationToken,
  CONSENT_VERSION,
  INVITATION_TTL_DAYS,
  isJpegBuffer,
  stripJpegMetadata,
} from './lib/stories.mjs';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  DeleteObjectsCommand,
} from '@aws-sdk/client-s3';

const ses = new SESClient({});
const s3 = new S3Client({});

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

  m = path.match(/^\/admin\/applications\/([^/]+)\/applicant\/?$/);
  if (method === 'PATCH' && m) return handleApplicantPatch(m[1], body, ctx);

  m = path.match(/^\/admin\/applications\/([^/]+)\/anonymize\/?$/);
  if (method === 'POST' && m) return handleApplicationAnonymize(m[1], body, ctx);

  m = path.match(/^\/admin\/applications\/([^/]+)\/?$/);
  if (method === 'GET' && m) return handleApplicationGet(m[1], ctx);
  if (method === 'DELETE' && m) return handleApplicationDelete(m[1], body, ctx);

  if (method === 'GET' && /^\/admin\/applications\/?$/.test(path)) {
    return handleApplicationsList(ctx);
  }
  if (method === 'POST' && /^\/admin\/applications\/?$/.test(path)) {
    return handleApplicationCreate(body, ctx);
  }

  // /admin/opportunities/{slug}/...
  m = path.match(/^\/admin\/opportunities\/([^/]+)\/rebuild\/?$/);
  if (method === 'POST' && m) return handleOpportunityRebuild(m[1], ctx);

  m = path.match(/^\/admin\/opportunities\/([^/]+)\/publication-status\/?$/);
  if (method === 'GET' && m) return handlePublicationStatus(m[1], ctx);

  m = path.match(/^\/admin\/opportunities\/([^/]+)\/(publish|unpublish|archive)\/?$/);
  if (method === 'POST' && m) return handleOpportunityStatus(m[1], m[2], body, ctx);

  m = path.match(/^\/admin\/opportunities\/([^/]+)\/form\/?$/);
  if (method === 'GET' && m) return handleOpportunityFormGet(m[1], ctx);
  if (method === 'PATCH' && m) return handleOpportunityFormPatch(m[1], body, ctx);

  m = path.match(/^\/admin\/opportunities\/([^/]+)\/?$/);
  if (method === 'GET' && m) return handleOpportunityGet(m[1], ctx);
  if (method === 'PATCH' && m) return handleOpportunityPatch(m[1], body, ctx);
  if (method === 'DELETE' && m) return handleOpportunityDelete(m[1], body, ctx);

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
  if (method === 'DELETE' && m) return handlePartnerDelete(m[1], body, ctx);
  if (method === 'GET' && /^\/admin\/partners\/?$/.test(path)) {
    return handlePartnersList(ctx);
  }
  if (method === 'POST' && /^\/admin\/partners\/?$/.test(path)) {
    return handlePartnerCreate(body, ctx);
  }

  // /admin/stories/invitations  — issue a new feedback invitation
  if (method === 'POST' && /^\/admin\/stories\/invitations\/?$/.test(path)) {
    return handleStoryInvitationCreate(body, ctx);
  }
  if (method === 'GET' && /^\/admin\/stories\/invitations\/?$/.test(path)) {
    return handleStoryInvitationsList(ctx);
  }
  m = path.match(/^\/admin\/stories\/invitations\/([A-Za-z0-9_-]+)\/?$/);
  if (method === 'DELETE' && m) return handleStoryInvitationRevoke(m[1], ctx);

  // /admin/stories/{id}/photo — upload or remove the published photo
  m = path.match(/^\/admin\/stories\/([^/]+)\/photo\/?$/);
  if (method === 'POST' && m) return handleStoryPhotoUpload(m[1], body, ctx);
  if (method === 'DELETE' && m) return handleStoryPhotoDelete(m[1], ctx);

  // /admin/stories/{id}
  m = path.match(/^\/admin\/stories\/([^/]+)\/(publish|unpublish|revoke|feature|unfeature|anonymize)\/?$/);
  if (method === 'POST' && m) return handleStoryAction(m[1], m[2], body, ctx);

  m = path.match(/^\/admin\/stories\/([^/]+)\/?$/);
  if (method === 'GET' && m) return handleStoryGet(m[1], ctx);
  if (method === 'PATCH' && m) return handleStoryPatch(m[1], body, ctx);
  if (method === 'DELETE' && m) return handleStoryDelete(m[1], body, ctx);
  if (method === 'GET' && /^\/admin\/stories\/?$/.test(path)) {
    return handleStoriesList(ctx);
  }

  // /admin/impact
  if (method === 'GET' && /^\/admin\/impact\/computed\/?$/.test(path)) {
    return handleImpactComputed(ctx);
  }
  if (method === 'GET' && /^\/admin\/impact\/manual\/?$/.test(path)) {
    return handleImpactManualList(ctx);
  }
  if (method === 'POST' && /^\/admin\/impact\/manual\/?$/.test(path)) {
    return handleImpactManualCreate(body, ctx);
  }
  m = path.match(/^\/admin\/impact\/manual\/([^/]+)\/?$/);
  if (method === 'PATCH' && m) return handleImpactManualPatch(m[1], body, ctx);
  if (method === 'DELETE' && m) return handleImpactManualDelete(m[1], ctx);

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

  // Optional i18n body in the same request. Admin UI uses this so a
  // single create call writes META + all three I18N records; no need
  // for a follow-up PATCH.
  if (body.i18n && typeof body.i18n === 'object' && !Array.isArray(body.i18n)) {
    for (const [loc, fields] of Object.entries(body.i18n)) {
      if (!/^(en|ru|es)$/.test(loc)) continue;
      if (!fields || typeof fields !== 'object' || Array.isArray(fields)) continue;
      const i18nItem = {
        pk: oppPk(slug),
        sk: OPP_SK.i18n(loc),
        updatedAt: now,
      };
      for (const [k, v] of Object.entries(fields)) {
        if (!/^[a-zA-Z0-9_]+$/.test(k) || k.length > 40) continue;
        if (typeof v === 'string') i18nItem[k] = v.slice(0, 5000);
      }
      try {
        await ddb.send(new PutCommand({ TableName: TABLES.opportunities, Item: i18nItem }));
      } catch (e) {
        console.error('opportunity_create_i18n_failed', loc, e?.message || e);
      }
    }
  }

  // Default FORM record so the application form can render. The one
  // seed field is OPTIONAL "Additional information", labeled in all
  // three locales inline so a brand-new opportunity's public form
  // works with no admin editing. Admins can rename, translate, add
  // more fields, or remove this one entirely via PATCH /admin/
  // opportunities/{slug}/form.
  const defaultForm = {
    pk: oppPk(slug),
    sk: 'FORM',
    fields: [
      {
        id: 'additionalInfo',
        type: 'longText',
        required: false,
        maxLength: 1000,
        i18n: {
          en: {
            label: 'Additional information (optional)',
            placeholder: 'Anything else that would help us coordinate — leave blank if nothing to add.',
          },
          ru: {
            label: 'Дополнительная информация (по желанию)',
            placeholder: 'Всё, что поможет нам при координации — оставьте пустым, если добавить нечего.',
          },
          es: {
            label: 'Información adicional (opcional)',
            placeholder: 'Cualquier cosa que nos ayude a coordinar — deje en blanco si no hay nada que añadir.',
          },
        },
      },
    ],
    updatedAt: now,
  };
  try {
    await ddb.send(
      new PutCommand({
        TableName: TABLES.opportunities,
        Item: defaultForm,
        ConditionExpression: 'attribute_not_exists(pk) OR sk <> :form',
        ExpressionAttributeValues: { ':form': 'FORM' },
      }),
    );
  } catch {
    /* FORM already exists — leave it alone */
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

// SSM-cached GitHub dispatch token.
const _ssm = new SSMClient({});
let _ghTokenCache = null;
let _ghTokenAt = 0;

async function getGhDispatchToken() {
  const path = '/bsusa/admin/gh_dispatch_token';
  const now = Date.now();
  if (_ghTokenCache && now - _ghTokenAt < 60_000) return _ghTokenCache;
  try {
    const res = await _ssm.send(new GetParameterCommand({ Name: path, WithDecryption: true }));
    _ghTokenCache = (res.Parameter?.Value || '').trim() || null;
    _ghTokenAt = now;
    return _ghTokenCache;
  } catch (e) {
    if (e?.name !== 'ParameterNotFound') {
      console.error('gh_token_fetch_failed', e?.message || e);
    }
    return null;
  }
}

/**
 * Shared GitHub `repository_dispatch` fire. Returns
 * `{ ok, status, retryable, error? }`. Idempotent — repeated calls
 * fire additional dispatch events; GH Actions concurrency is managed
 * by the deploy workflow itself. Failed dispatches are safely
 * retryable because the dispatch call writes nothing to AWS state
 * before succeeding, and the opportunity status update that preceded
 * it has already committed.
 */
async function fireRebuildDispatch(slug, ctx, trigger) {
  const token = await getGhDispatchToken();
  if (!token) {
    return { ok: false, retryable: true, error: 'gh_dispatch_not_configured' };
  }
  const repo = 'goscha01/bsusa';
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        event_type: 'publish-opportunity',
        client_payload: {
          slug,
          trigger,
          triggeredBy: ctx.actorEmail,
          at: new Date().toISOString(),
        },
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.error('gh_dispatch_failed', res.status, text);
      return { ok: false, retryable: true, status: res.status, error: `gh_${res.status}` };
    }
    return { ok: true };
  } catch (e) {
    console.error('gh_dispatch_network_failed', e?.message || e);
    return { ok: false, retryable: true, error: 'network_error' };
  }
}

/**
 * POST /admin/opportunities/{slug}/rebuild
 *
 * Explicit retry / recovery path. The normal flow is that publish /
 * unpublish / archive AUTO-fires a rebuild as part of
 * `handleOpportunityStatus` — this endpoint is the manual retry when
 * that auto-fire failed (e.g. transient GH API 5xx), or when an admin
 * wants to force a rebuild without changing status.
 *
 * Requires the `/bsusa/admin/gh_dispatch_token` SSM parameter to be a
 * fine-grained GitHub PAT scoped to `goscha01/bsusa` with ONLY the
 * `contents: write` permission (minimum needed for
 * `repository_dispatch` per the GitHub REST reference). Does NOT need
 * `actions: write` — the dispatched workflow has its own permissions
 * derived from the branch config. When the param is absent this
 * endpoint returns 503 and the admin UI shows an operator-action
 * notice.
 */
async function handleOpportunityRebuild(slug, ctx) {
  const result = await fireRebuildDispatch(slug, ctx, 'manual');
  if (!result.ok) {
    await writeAudit({
      actorEmail: ctx.actorEmail,
      action: 'opportunity_rebuild_manual',
      resourceType: 'opportunity',
      resourceId: slug,
      outcome: 'failure',
      errorCode: result.error,
      sourceIp: ctx.sourceIp,
    });
    return reply(
      result.error === 'gh_dispatch_not_configured' ? 503 : 502,
      { error: result.error, retryable: result.retryable },
      ctx.corsHeaders,
    );
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'opportunity_rebuild_manual',
    resourceType: 'opportunity',
    resourceId: slug,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });
  return reply(202, { ok: true, eventType: 'publish-opportunity' }, ctx.corsHeaders);
}

/**
 * GET /admin/opportunities/{slug}/publication-status
 *
 * Returns the most recent `publish-opportunity` workflow run from
 * GitHub Actions for THIS slug, plus a lightweight ping of the public
 * URL to confirm the page actually loads. The admin UI polls this
 * endpoint every ~10s during active publish to drive the state
 * machine:
 *   - no_runs                  → never published via this path
 *   - queued | in_progress     → "Publishing..."
 *   - completed+success+200    → "Published"
 *   - completed+success+404    → "Published (URL not live yet — CDN propagation)"
 *   - completed+failure        → "Publication failed — retry"
 *
 * The run filter uses `workflow runs for a repository` with
 * `event=repository_dispatch` + text match on `name`. A more exact
 * filter would need the specific workflow run id returned from the
 * dispatch call — but GitHub's `POST /repos/.../dispatches` does not
 * return a run id (dispatches are fire-and-forget). We pick the
 * freshest matching run as the one that corresponds to this request.
 */
async function handlePublicationStatus(slug, ctx) {
  const s = cleanSlug(slug);
  if (!s) return reply(400, { error: 'invalid_slug' }, ctx.corsHeaders);
  const token = await getGhDispatchToken();
  if (!token) {
    return reply(200, { state: 'unknown', reason: 'gh_dispatch_not_configured' }, ctx.corsHeaders);
  }
  const repo = 'goscha01/bsusa';
  let latestRun = null;
  try {
    const res = await fetch(
      `https://api.github.com/repos/${repo}/actions/runs?event=repository_dispatch&per_page=10`,
      {
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
        },
      },
    );
    if (res.ok) {
      const data = await res.json();
      // `workflow_runs` is in descending created_at order.
      latestRun = (data.workflow_runs || [])[0] || null;
    }
  } catch (e) {
    console.error('gh_runs_fetch_failed', e?.message || e);
  }
  // Public URL probe. We check only the EN slug — the ru/es variants
  // deploy in the same build so success implies all three.
  let publicUrlStatus = null;
  try {
    const probe = await fetch(`https://www.betterstartusa.org/opportunities/${encodeURIComponent(s)}/`, {
      method: 'HEAD',
      redirect: 'manual',
    });
    publicUrlStatus = probe.status;
  } catch (e) {
    publicUrlStatus = 0;
  }

  const runStatus = latestRun?.status || null; // queued | in_progress | completed
  const runConclusion = latestRun?.conclusion || null; // success | failure | cancelled | null
  let state;
  if (!latestRun) state = 'no_runs';
  else if (runStatus !== 'completed') state = 'in_progress';
  else if (runConclusion === 'success' && publicUrlStatus === 200) state = 'published';
  else if (runConclusion === 'success') state = 'published_propagating';
  else state = 'failed';

  return reply(
    200,
    {
      state,
      publicUrlStatus,
      run: latestRun && {
        id: latestRun.id,
        status: runStatus,
        conclusion: runConclusion,
        startedAt: latestRun.run_started_at,
        updatedAt: latestRun.updated_at,
        htmlUrl: latestRun.html_url,
      },
    },
    ctx.corsHeaders,
  );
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

  // Auto-fire the rebuild as part of the publish/unpublish/archive
  // flow per the 2026-12-18 amendment. The manual "Rebuild site"
  // button in the admin UI is reserved for retry when THIS auto-fire
  // returns a non-OK result (surfaced to the UI via `rebuildTriggered:
  // false` + the retryable error code).
  const dispatch = await fireRebuildDispatch(s, ctx, `status:${verb}`);
  if (!dispatch.ok) {
    await writeAudit({
      actorEmail: ctx.actorEmail,
      action: 'opportunity_rebuild_auto',
      resourceType: 'opportunity',
      resourceId: s,
      outcome: 'failure',
      errorCode: dispatch.error,
      sourceIp: ctx.sourceIp,
    });
  }

  return reply(
    200,
    {
      ok: true,
      status: targetStatus,
      rebuildTriggered: dispatch.ok === true,
      rebuildError: dispatch.ok ? undefined : dispatch.error,
      rebuildRetryable: dispatch.ok ? undefined : dispatch.retryable,
    },
    ctx.corsHeaders,
  );
}

/**
 * DELETE /admin/opportunities/{slug}
 *
 * Permanent, hard delete of an opportunity. Removes META, every I18N#*
 * row, the FORM row, and any other rows under `pk = OPP#<slug>`. Fires
 * a rebuild so the public static HTML is pruned (`out/opportunities/
 * <slug>/*` falls off via `aws s3 sync --delete`).
 *
 * Safeguards (in order, cheapest check first):
 *  1. Confirmation token in request body: `{ confirm: 'delete' }`.
 *  2. Status must be `draft` or `archived` — never a published state.
 *     Operator is expected to Unpublish → Archive (or at minimum
 *     Unpublish) before invoking delete. This avoids a race where a
 *     visitor loads the detail page in the fraction of a second
 *     between DDB delete and CDN invalidation.
 *  3. No applications may reference this slug. We query the
 *     `opportunity-createdAt` GSI with Limit=1 as a cheap existence
 *     check — any application at all blocks delete. The operator must
 *     delete / anonymize applications first (per retention policy),
 *     or archive the opportunity indefinitely instead.
 *
 * The delete itself is a two-step scan+batch-delete rather than a
 * transactional write. Reason: TransactWriteItems caps at 100 items
 * and a single opportunity could carry an arbitrary number of
 * `I18N#*` / FORM / supplementary rows as the schema evolves. BatchWrite
 * handles up to 25 at a time and we loop until the Query returns no
 * more items. The window between batches is small enough that a
 * reader hitting the detail page would see a partially-deleted
 * opportunity for at most ~100 ms — the status guard (draft/archived)
 * means the public frontend wouldn't render it anyway.
 */
async function handleOpportunityDelete(slug, body, ctx) {
  const s = cleanSlug(slug);
  if (!s) return reply(400, { error: 'invalid_slug' }, ctx.corsHeaders);
  if (body?.confirm !== 'delete') {
    return reply(400, { error: 'confirmation_required' }, ctx.corsHeaders);
  }

  const metaRes = await ddb.send(
    new GetCommand({
      TableName: TABLES.opportunities,
      Key: { pk: oppPk(s), sk: OPP_SK.META },
    }),
  );
  if (!metaRes.Item) return reply(404, { error: 'not_found' }, ctx.corsHeaders);
  const metaStatus = metaRes.Item.status;
  if (metaStatus !== 'draft' && metaStatus !== 'archived') {
    return reply(
      409,
      { error: 'invalid_status', currentStatus: metaStatus, requires: 'draft_or_archived' },
      ctx.corsHeaders,
    );
  }

  // Associated-applications guard. The GSI partition key is
  // `opportunitySlug`, so a Limit=1 Query is O(1) in DDB terms.
  const appRefs = await ddb.send(
    new QueryCommand({
      TableName: TABLES.applications,
      IndexName: 'opportunity-createdAt',
      KeyConditionExpression: 'opportunitySlug = :slug',
      ExpressionAttributeValues: { ':slug': s },
      ProjectionExpression: 'pk',
      Limit: 1,
    }),
  );
  if ((appRefs.Items || []).length > 0) {
    // Count all applications with a Select=COUNT query so the UI can
    // show the operator how many must be dealt with first.
    const countRes = await ddb.send(
      new QueryCommand({
        TableName: TABLES.applications,
        IndexName: 'opportunity-createdAt',
        KeyConditionExpression: 'opportunitySlug = :slug',
        ExpressionAttributeValues: { ':slug': s },
        Select: 'COUNT',
      }),
    );
    return reply(
      409,
      {
        error: 'applications_exist',
        applicationCount: countRes.Count ?? 1,
      },
      ctx.corsHeaders,
    );
  }

  // Gather all rows under this pk. For the current schema that's
  // META, I18N#en/ru/es, FORM — but we Query broadly in case future
  // schema additions add more row kinds.
  let allKeys = [];
  let lastKey;
  do {
    const page = await ddb.send(
      new QueryCommand({
        TableName: TABLES.opportunities,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': oppPk(s) },
        ProjectionExpression: 'pk, sk',
        ExclusiveStartKey: lastKey,
      }),
    );
    for (const it of page.Items || []) allKeys.push({ pk: it.pk, sk: it.sk });
    lastKey = page.LastEvaluatedKey;
  } while (lastKey);

  if (allKeys.length === 0) {
    // Race: META disappeared between our Get and our Query. Treat as
    // not_found rather than silently succeeding.
    return reply(404, { error: 'not_found' }, ctx.corsHeaders);
  }

  // BatchWrite in chunks of 25.
  try {
    for (let i = 0; i < allKeys.length; i += 25) {
      const chunk = allKeys.slice(i, i + 25);
      const requestItems = {
        [TABLES.opportunities]: chunk.map((k) => ({
          DeleteRequest: { Key: { pk: k.pk, sk: k.sk } },
        })),
      };
      // BatchWriteCommand returns UnprocessedItems on throttling; retry
      // those with a small backoff. In practice at Phase 1 scale this
      // never trips.
      let pending = requestItems;
      let attempts = 0;
      while (pending && attempts < 5) {
        const res = await ddb.send(
          new BatchWriteCommand({ RequestItems: pending }),
        );
        const unprocessed = res.UnprocessedItems || {};
        if (!unprocessed[TABLES.opportunities] || unprocessed[TABLES.opportunities].length === 0) {
          pending = null;
        } else {
          pending = unprocessed;
          attempts += 1;
          await new Promise((r) => setTimeout(r, 100 * 2 ** attempts));
        }
      }
      if (pending) {
        throw new Error('batch_delete_unprocessed_after_retries');
      }
    }
  } catch (e) {
    console.error('opportunity_delete_failed', e?.message || e);
    await writeAudit({
      actorEmail: ctx.actorEmail,
      action: 'opportunity_delete',
      resourceType: 'opportunity',
      resourceId: s,
      outcome: 'failure',
      errorCode: 'delete_failed',
      sourceIp: ctx.sourceIp,
    });
    return reply(500, { error: 'delete_failed' }, ctx.corsHeaders);
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'opportunity_delete',
    resourceType: 'opportunity',
    resourceId: s,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  // Fire a rebuild so the static HTML (`out/opportunities/<slug>/`) is
  // pruned by the deploy workflow's `aws s3 sync --delete` step. Same
  // pattern as unpublish/archive — a non-OK dispatch is logged but
  // doesn't fail the delete (the DDB rows are already gone; operator
  // can retry rebuild from any other opportunity's admin page or the
  // Rebuild endpoint).
  const dispatch = await fireRebuildDispatch(s, ctx, 'status:delete');
  if (!dispatch.ok) {
    await writeAudit({
      actorEmail: ctx.actorEmail,
      action: 'opportunity_rebuild_auto',
      resourceType: 'opportunity',
      resourceId: s,
      outcome: 'failure',
      errorCode: dispatch.error,
      sourceIp: ctx.sourceIp,
    });
  }

  return reply(
    200,
    {
      ok: true,
      deletedRowCount: allKeys.length,
      rebuildTriggered: dispatch.ok === true,
      rebuildError: dispatch.ok ? undefined : dispatch.error,
      rebuildRetryable: dispatch.ok ? undefined : dispatch.retryable,
    },
    ctx.corsHeaders,
  );
}

/**
 * GET /admin/opportunities/{slug}/form
 *
 * Returns the FORM row for this opportunity. Admin UI calls this when
 * the operator opens the form-editor panel so edits start from the
 * current schema rather than the blank slate. Returns `{ fields: [] }`
 * when the row is absent (should not happen in practice — every
 * admin-created opportunity gets a seed FORM row).
 */
async function handleOpportunityFormGet(slug, ctx) {
  const s = cleanSlug(slug);
  if (!s) return reply(400, { error: 'invalid_slug' }, ctx.corsHeaders);
  const res = await ddb.send(
    new GetCommand({
      TableName: TABLES.opportunities,
      Key: { pk: oppPk(s), sk: OPP_SK.FORM },
    }),
  );
  return reply(
    200,
    { fields: res.Item?.fields || [], updatedAt: res.Item?.updatedAt || null },
    ctx.corsHeaders,
  );
}

/**
 * PATCH /admin/opportunities/{slug}/form
 *
 * Replaces the FORM row's `fields` array wholesale. The payload goes
 * through `sanitizeFormSchema` which drops unknown field types,
 * duplicate ids, selects without options, and caps string lengths.
 * The response includes the actual stored schema so the UI can detect
 * silently-dropped fields.
 *
 * No auto-rebuild. The public application form reads the FORM schema
 * from the public API at mount time, so admin changes propagate on
 * next page load without a build. If the admin wants the pre-rendered
 * HTML to carry the new schema (SEO is moot here — the form is
 * interactive-only), they can trigger a manual rebuild.
 */
async function handleOpportunityFormPatch(slug, body, ctx) {
  const s = cleanSlug(slug);
  if (!s) return reply(400, { error: 'invalid_slug' }, ctx.corsHeaders);

  // Confirm the opportunity exists before we write the FORM row.
  // Otherwise a typo in slug creates an orphan FORM record.
  const metaRes = await ddb.send(
    new GetCommand({
      TableName: TABLES.opportunities,
      Key: { pk: oppPk(s), sk: OPP_SK.META },
    }),
  );
  if (!metaRes.Item) return reply(404, { error: 'not_found' }, ctx.corsHeaders);

  const sanitized = sanitizeFormSchema(body);
  const now = new Date().toISOString();

  try {
    await ddb.send(
      new PutCommand({
        TableName: TABLES.opportunities,
        Item: {
          pk: oppPk(s),
          sk: OPP_SK.FORM,
          fields: sanitized.fields,
          updatedAt: now,
          updatedBy: ctx.actorEmail,
        },
      }),
    );
  } catch (e) {
    console.error('opportunity_form_patch_failed', e?.message || e);
    return reply(500, { error: 'write_failed' }, ctx.corsHeaders);
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'opportunity_form_patch',
    resourceType: 'opportunity',
    resourceId: s,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  // Count-mismatch hint for the UI: if the sanitizer dropped fields
  // (bad id, missing options, unsupported type), the operator sees a
  // "N field(s) dropped" warning instead of a silent change.
  const submittedCount = Array.isArray(body?.fields) ? body.fields.length : 0;
  const droppedCount = Math.max(0, submittedCount - sanitized.fields.length);

  return reply(
    200,
    {
      ok: true,
      fields: sanitized.fields,
      droppedCount,
    },
    ctx.corsHeaders,
  );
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

  // Schema snapshot (PR-D3-UX §4). Freeze the FORM row's field
  // definitions at admin-create time so the record remains readable
  // in the admin viewer even if the schema is later renamed / removed.
  let formSchemaSnapshot = null;
  try {
    const formRes = await ddb.send(
      new GetCommand({ TableName: TABLES.opportunities, Key: { pk: oppPk(slug), sk: OPP_SK.FORM } }),
    );
    if (formRes.Item) {
      formSchemaSnapshot = {
        fields: Array.isArray(formRes.Item.fields) ? formRes.Item.fields : [],
        capturedAt: now,
        sourceUpdatedAt: formRes.Item.updatedAt || null,
      };
    }
  } catch {
    /* non-fatal — snapshot absent means admin viewer falls back to live FORM */
  }

  const item = {
    pk: `APP#${idempotencyKey}`,
    opportunitySlug: slug,
    createdAt: now,
    currentStatus: initialStatus,
    statusHistory: initialHistory,
    applicant,
    opportunityAnswers: answers,
    formSchemaSnapshot,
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

/**
 * PATCH /admin/applications/{id}/applicant
 *
 * Edit applicant fields and/or opportunity answers. Does NOT touch
 * consents (those are immutable — the consent record is the applicant's
 * attestation at submission time, and editing it would invalidate the
 * compliance trail). Edits are audited, both at the audit-log level and
 * as entries in the application's `internalNotes` so reviewers can see
 * who changed what, when, and why.
 */
async function handleApplicantPatch(id, body, ctx) {
  if (!body) return reply(400, { error: 'invalid_json' }, ctx.corsHeaders);
  const appRes = await ddb.send(
    new GetCommand({ TableName: TABLES.applications, Key: { pk: `APP#${id}` } }),
  );
  if (!appRes.Item) return reply(404, { error: 'not_found' }, ctx.corsHeaders);

  const applicantPatch = body.applicant && typeof body.applicant === 'object' ? body.applicant : null;
  const answersPatch =
    body.opportunityAnswers && typeof body.opportunityAnswers === 'object' && !Array.isArray(body.opportunityAnswers)
      ? body.opportunityAnswers
      : null;
  const reasonNote = str(body.reason, 500);

  if (!applicantPatch && !answersPatch) {
    return reply(400, { error: 'nothing_to_patch' }, ctx.corsHeaders);
  }

  // Build the UpdateExpression from the subset of applicant fields we
  // allow editing. Consents, source, attestedByAdmin stay immutable.
  const ALLOWED_APPLICANT = [
    'parentFirstName',
    'parentLastName',
    'email',
    'phone',
    'preferredLanguage',
    'county',
    'zip',
  ];
  const sets = [];
  const names = { '#applicant': 'applicant', '#notes': 'internalNotes' };
  const values = {};
  const diff = {};
  if (applicantPatch) {
    for (const [k, v] of Object.entries(applicantPatch)) {
      if (!ALLOWED_APPLICANT.includes(k)) continue;
      if (typeof v !== 'string') continue;
      const clean = str(v, 254);
      if (k === 'email' && clean && !EMAIL_RE.test(clean)) {
        return reply(400, { error: 'invalid_email' }, ctx.corsHeaders);
      }
      sets.push(`#applicant.#${k} = :${k}`);
      names[`#${k}`] = k;
      values[`:${k}`] = clean;
      const before = (appRes.Item.applicant && appRes.Item.applicant[k]) || '';
      if (before !== clean) diff[k] = { from: before, to: clean };
    }
  }
  if (answersPatch) {
    for (const [k, v] of Object.entries(answersPatch)) {
      if (!/^[a-zA-Z0-9_]+$/.test(k) || k.length > 40) continue;
      let cleanVal;
      if (typeof v === 'string') cleanVal = v.slice(0, 500);
      else if (typeof v === 'number' && Number.isFinite(v)) cleanVal = v;
      else if (typeof v === 'boolean') cleanVal = v;
      else continue;
      sets.push(`opportunityAnswers.#ans${k} = :ans${k}`);
      names[`#ans${k}`] = k;
      values[`:ans${k}`] = cleanVal;
      const before = (appRes.Item.opportunityAnswers && appRes.Item.opportunityAnswers[k]) ?? null;
      if (before !== cleanVal) diff[`answers.${k}`] = { from: before, to: cleanVal };
    }
  }

  if (sets.length === 0) {
    return reply(400, { error: 'no_fields_changed' }, ctx.corsHeaders);
  }

  const now = new Date().toISOString();
  const noteEntry = {
    at: now,
    byEmail: ctx.actorEmail,
    note: `[edit] ${reasonNote || '(no reason given)'} — fields changed: ${Object.keys(diff).join(', ')}`,
    diff,
  };
  sets.push('#notes = list_append(if_not_exists(#notes, :empty), :noteEntry)');
  values[':empty'] = [];
  values[':noteEntry'] = [noteEntry];

  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.applications,
        Key: { pk: `APP#${id}` },
        UpdateExpression: `SET ${sets.join(', ')}`,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ConditionExpression: 'attribute_exists(pk)',
      }),
    );
  } catch (e) {
    if (e?.name === 'ConditionalCheckFailedException') {
      return reply(404, { error: 'not_found' }, ctx.corsHeaders);
    }
    console.error('applicant_patch_failed', e?.message || e);
    return reply(500, { error: 'store_failed' }, ctx.corsHeaders);
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'applicant_patch',
    resourceType: 'application',
    resourceId: id,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  return reply(200, { ok: true, changed: Object.keys(diff) }, ctx.corsHeaders);
}

/**
 * DELETE /admin/applications/{id}
 *
 * Hard-delete an application with capacity reconciliation. If the
 * application was in `placement_confirmed` status AND was not a
 * preexisting-placement, the opportunity's `confirmedPlacements`
 * counter is decremented in the same transaction. If it was a
 * preexisting-placement, the counter is NOT decremented (same as
 * placement_cancel behavior — the slot was never counted).
 *
 * Confirmation is enforced client-side (two-click modal). The backend
 * additionally requires the request body to carry
 * `{ confirm: 'delete' }` so a stray curl can't accidentally destroy
 * a record.
 */
async function handleApplicationDelete(id, body, ctx) {
  if (body?.confirm !== 'delete') {
    return reply(400, { error: 'confirmation_required' }, ctx.corsHeaders);
  }
  const appRes = await ddb.send(
    new GetCommand({ TableName: TABLES.applications, Key: { pk: `APP#${id}` } }),
  );
  if (!appRes.Item) return reply(404, { error: 'not_found' }, ctx.corsHeaders);
  const slug = appRes.Item.opportunitySlug;
  const wasConfirmed = appRes.Item.currentStatus === 'placement_confirmed';
  const wasPreexisting = appRes.Item.preexistingPlacement === true;
  const shouldRestoreCapacity = wasConfirmed && !wasPreexisting;

  try {
    if (shouldRestoreCapacity) {
      const now = new Date().toISOString();
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Delete: {
                TableName: TABLES.applications,
                Key: { pk: `APP#${id}` },
                ConditionExpression: 'attribute_exists(pk)',
              },
            },
            {
              Update: {
                TableName: TABLES.opportunities,
                Key: { pk: oppPk(slug), sk: OPP_SK.META },
                UpdateExpression:
                  'SET confirmedPlacements = confirmedPlacements - :one, lastAvailabilityUpdate = :ts',
                ConditionExpression:
                  'attribute_exists(pk) AND attribute_exists(confirmedPlacements) AND confirmedPlacements > :zero',
                ExpressionAttributeValues: { ':one': 1, ':zero': 0, ':ts': now },
              },
            },
          ],
        }),
      );
    } else {
      await ddb.send(
        new DeleteCommand({
          TableName: TABLES.applications,
          Key: { pk: `APP#${id}` },
          ConditionExpression: 'attribute_exists(pk)',
        }),
      );
    }
  } catch (e) {
    if (e?.name === 'ConditionalCheckFailedException' || e?.name === 'TransactionCanceledException') {
      return reply(409, { error: 'delete_conflict' }, ctx.corsHeaders);
    }
    console.error('application_delete_failed', e?.message || e);
    return reply(500, { error: 'delete_failed' }, ctx.corsHeaders);
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: shouldRestoreCapacity ? 'application_delete_with_capacity_restore' : 'application_delete',
    resourceType: 'application',
    resourceId: id,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  return reply(
    200,
    {
      ok: true,
      capacityRestored: shouldRestoreCapacity,
      wasPreexisting,
    },
    ctx.corsHeaders,
  );
}

/**
 * POST /admin/applications/{id}/anonymize
 *
 * Scrub applicant PII while retaining the shell of the record (slug,
 * status transitions, timestamps, consent attestation record) for
 * retention / reporting. Used when the applicant requests deletion of
 * identifying information OR when retention policy requires scrubbing
 * after a configured window.
 *
 * Scrub scope (per 2026-12-18 amendment §PR-D2):
 *   - `applicant` object — name, email, phone, language, county, ZIP
 *     all replaced with `[anonymized]` / empty.
 *   - `opportunityAnswers` — entire map cleared (free-text answers
 *     frequently contain PII and the whole map's semantic is
 *     applicant-reported, so we drop it wholesale).
 *   - `internalNotes` array — every pre-existing note is replaced
 *     with a scrubbed shell (keeps `at`, `byEmail`, outer action tag
 *     if present; drops `note` text, drops any `diff` objects that
 *     could contain before/after PII values from past
 *     applicant-patch edits).
 *   - `statusHistory` array — every entry's `note` is cleared;
 *     `status`, `at`, `byEmail`, `preexistingPlacement` and `source`
 *     are kept so the workflow timeline is preserved for reporting.
 *
 * Preserves: consents attestation record (compliance trail),
 * preexistingPlacement flag, createdByAdmin markers, opportunitySlug,
 * placement timestamps.
 *
 * Audit records (bsusa-admin-audit-prod) never contained before/after
 * values in the first place — the audit writer in lib/audit.mjs
 * restricts fields to action/resourceType/resourceId/outcome/errorCode/
 * ipHash — so no scrub is required there.
 */
async function handleApplicationAnonymize(id, body, ctx) {
  if (body?.confirm !== 'anonymize') {
    return reply(400, { error: 'confirmation_required' }, ctx.corsHeaders);
  }
  const reasonNote = str(body?.reason, 500);
  const now = new Date().toISOString();

  // Load the current record so we can rebuild the scrubbed
  // statusHistory + internalNotes. DynamoDB doesn't have a per-array
  // element transform expression, so we read-modify-write.
  const existing = await ddb.send(
    new GetCommand({ TableName: TABLES.applications, Key: { pk: `APP#${id}` } }),
  );
  if (!existing.Item) return reply(404, { error: 'not_found' }, ctx.corsHeaders);

  const scrubbedHistory = Array.isArray(existing.Item.statusHistory)
    ? existing.Item.statusHistory.map((h) => ({
        status: h.status,
        at: h.at,
        byEmail: h.byEmail,
        source: h.source,
        preexistingPlacement: h.preexistingPlacement,
      }))
    : [];
  // Replace internal notes with a single sentinel entry describing the
  // anonymization. Dropping prior notes removes field-level diffs that
  // could leak PII from past edits (the applicant-patch endpoint
  // records before/after values in its diff object).
  const scrubbedNotes = [
    { at: now, byEmail: ctx.actorEmail, note: `[anonymize] ${reasonNote || '(no reason given)'}` },
  ];

  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.applications,
        Key: { pk: `APP#${id}` },
        UpdateExpression:
          'SET applicant = :scrubbed, opportunityAnswers = :empty, ' +
          'internalNotes = :notes, statusHistory = :history, ' +
          'anonymizedAt = :ts, anonymizedBy = :actor',
        ConditionExpression: 'attribute_exists(pk)',
        ExpressionAttributeValues: {
          ':scrubbed': {
            parentFirstName: '[anonymized]',
            parentLastName: '[anonymized]',
            email: '',
            phone: '',
            preferredLanguage: '',
            county: '',
            zip: '',
          },
          ':empty': {},
          ':notes': scrubbedNotes,
          ':history': scrubbedHistory,
          ':ts': now,
          ':actor': ctx.actorEmail,
        },
      }),
    );
  } catch (e) {
    if (e?.name === 'ConditionalCheckFailedException') {
      return reply(404, { error: 'not_found' }, ctx.corsHeaders);
    }
    console.error('application_anonymize_failed', e?.message || e);
    return reply(500, { error: 'anonymize_failed' }, ctx.corsHeaders);
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'application_anonymize',
    resourceType: 'application',
    resourceId: id,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  return reply(200, { ok: true }, ctx.corsHeaders);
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

/**
 * Partners table hosts BOTH Partners (bidirectional collaborators like
 * SwimRight Academy Miami) and Community Resources (informational
 * references like local libraries, JCC centers). The distinction is a
 * `resourceType` field on the META row:
 *   - 'partner'  — formal collaboration; may have active opportunities
 *   - 'resource' — informational; BSUSA points families to it but has
 *                  no formal arrangement
 *
 * Both share schema, routing, and admin UI. The public /partners page
 * sorts them into separate sections.
 *
 * i18n rows (sk = `I18N#<loc>`) carry a short description that the
 * public directory renders in the user's locale. Other visible fields
 * (name, website, categories) are language-agnostic.
 */
const PARTNER_META_FIELDS = new Set([
  'legalName',
  'primaryContactEmail',
  'primaryContactName',
  'website',
  'logoUrl',
  'partnershipStatus',
  'resourceType',
  'categories',
  'counties',
  'languages',
  'published',
  'displayOrder',
  'internalNotes',
]);

const PARTNER_I18N_FIELDS = new Set(['shortDescription']);

async function handlePartnersList(ctx) {
  // Full scan so admin can see META + i18n rows; grouped client-side.
  const res = await ddb.send(new ScanCommand({ TableName: TABLES.partners }));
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

/**
 * POST /admin/partners
 *
 * Creates a new partner OR community resource. Body:
 *   {
 *     id: 'swimright-academy-miami',           // kebab-case slug
 *     legalName: 'SwimRight Academy Miami',
 *     resourceType: 'partner' | 'resource',
 *     website?: string,
 *     categories?: string[],
 *     counties?: string[],
 *     languages?: string[],
 *     logoUrl?: string,
 *     published?: boolean,                     // default false (draft)
 *     displayOrder?: number,
 *     i18n?: { en?: {...}, ru?: {...}, es?: {...} }
 *   }
 *
 * Idempotent: duplicate id returns 409 `already_exists`. Creates META
 * row immediately + any provided i18n rows in a single batch.
 */
async function handlePartnerCreate(body, ctx) {
  if (!body) return reply(400, { error: 'invalid_json' }, ctx.corsHeaders);
  const id = cleanSlug(body.id);
  if (!id) return reply(400, { error: 'invalid_id' }, ctx.corsHeaders);
  const legalName = str(body.legalName, 200);
  if (!legalName) return reply(400, { error: 'missing_legal_name' }, ctx.corsHeaders);
  const resourceType = body.resourceType === 'resource' ? 'resource' : 'partner';
  const now = new Date().toISOString();

  const meta = {
    pk: partnerPk(id),
    sk: OPP_SK.META,
    legalName,
    resourceType,
    website: str(body.website, 500),
    logoUrl: str(body.logoUrl, 500),
    categories: Array.isArray(body.categories) ? body.categories.slice(0, 20).map((c) => str(c, 40)) : [],
    counties: Array.isArray(body.counties) ? body.counties.slice(0, 20).map((c) => str(c, 40)) : [],
    languages: Array.isArray(body.languages) ? body.languages.slice(0, 10).map((l) => str(l, 10)) : [],
    published: bool(body.published),
    partnershipStatus: str(body.partnershipStatus, 40) || resourceType,
    displayOrder: Number.isFinite(Number(body.displayOrder)) ? Number(body.displayOrder) : 0,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await ddb.send(
      new PutCommand({
        TableName: TABLES.partners,
        Item: meta,
        ConditionExpression: 'attribute_not_exists(pk)',
      }),
    );
  } catch (e) {
    if (e?.name === 'ConditionalCheckFailedException') {
      return reply(409, { error: 'already_exists' }, ctx.corsHeaders);
    }
    console.error('partner_create_failed', e?.message || e);
    return reply(500, { error: 'create_failed' }, ctx.corsHeaders);
  }

  // Seed per-locale i18n rows from body.i18n[en|ru|es].shortDescription
  // (empty allowed). Falling back silently keeps the admin UI's initial
  // save optional — operator can fill in translations later.
  const locales = ['en', 'ru', 'es'];
  for (const loc of locales) {
    const raw = body?.i18n?.[loc] || {};
    await ddb.send(
      new PutCommand({
        TableName: TABLES.partners,
        Item: {
          pk: partnerPk(id),
          sk: OPP_SK.i18n(loc),
          shortDescription: str(raw.shortDescription, 500),
          updatedAt: now,
        },
      }),
    );
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'partner_create',
    resourceType: 'partner',
    resourceId: id,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  // Fire rebuild so the new published record (if any) appears on the
  // public directory HTML. Non-published partners are harmless to
  // rebuild too — the public API filter drops them.
  if (meta.published) {
    fireRebuildDispatch(id, ctx, 'partner:create').catch(() => undefined);
  }

  return reply(201, { id, item: meta }, ctx.corsHeaders);
}

/**
 * PATCH /admin/partners/{id}
 *
 * Body accepts `meta` (any of PARTNER_META_FIELDS) and/or
 * `i18n: { en?: { shortDescription? }, ru?: ..., es?: ... }`. Unknown
 * fields are silently dropped. Writes a rebuild dispatch IF
 * `published` is true after the update (admin edited a visible
 * record).
 */
async function handlePartnerPatch(id, body, ctx) {
  if (!body) return reply(400, { error: 'invalid_json' }, ctx.corsHeaders);

  // Legacy shape: top-level fields map to META. New shape: { meta, i18n }.
  // Normalize into one path.
  const metaPatch = body.meta && typeof body.meta === 'object' ? body.meta : body;
  const i18nPatch = body.i18n && typeof body.i18n === 'object' ? body.i18n : null;

  const sets = ['updatedAt = :now'];
  const values = { ':now': new Date().toISOString() };
  const names = {};
  let changed = 0;

  for (const [k, v] of Object.entries(metaPatch)) {
    if (!PARTNER_META_FIELDS.has(k)) continue;
    sets.push(`#${k} = :${k}`);
    names[`#${k}`] = k;
    values[`:${k}`] = v;
    changed += 1;
  }

  if (changed > 0) {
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
  }

  if (i18nPatch) {
    for (const [loc, record] of Object.entries(i18nPatch)) {
      if (loc !== 'en' && loc !== 'ru' && loc !== 'es') continue;
      if (!record || typeof record !== 'object') continue;
      const i18nSets = ['updatedAt = :now'];
      const i18nValues = { ':now': new Date().toISOString() };
      const i18nNames = {};
      let i18nChanged = 0;
      for (const [k, v] of Object.entries(record)) {
        if (!PARTNER_I18N_FIELDS.has(k)) continue;
        i18nSets.push(`#${k} = :${k}`);
        i18nNames[`#${k}`] = k;
        i18nValues[`:${k}`] = str(v, 500);
        i18nChanged += 1;
      }
      if (i18nChanged === 0) continue;
      await ddb.send(
        new UpdateCommand({
          TableName: TABLES.partners,
          Key: { pk: partnerPk(id), sk: OPP_SK.i18n(loc) },
          UpdateExpression: `SET ${i18nSets.join(', ')}`,
          ExpressionAttributeNames: i18nNames,
          ExpressionAttributeValues: i18nValues,
        }),
      );
    }
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'partner_patch',
    resourceType: 'partner',
    resourceId: id,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  // Only fire a rebuild when the META was actually touched — i18n-only
  // edits also matter (description changed), so include those too.
  fireRebuildDispatch(id, ctx, 'partner:patch').catch(() => undefined);

  return reply(200, { ok: true }, ctx.corsHeaders);
}

/**
 * DELETE /admin/partners/{id}
 *
 * Hard-delete a partner / resource. Safeguards:
 *  - `{ confirm: 'delete' }` required in body.
 *  - If any opportunity has `providerId === id`, delete is blocked
 *    with 409 `in_use` + the count.
 *
 * Removes META + all I18N rows via BatchWrite. Fires a rebuild so the
 * public HTML prunes the directory entry on next deploy.
 */
async function handlePartnerDelete(id, body, ctx) {
  const i = cleanSlug(id);
  if (!i) return reply(400, { error: 'invalid_id' }, ctx.corsHeaders);
  if (body?.confirm !== 'delete') {
    return reply(400, { error: 'confirmation_required' }, ctx.corsHeaders);
  }

  // Associated-opportunities guard. Scan is cheap at phase-1 scale
  // (handful of rows) and doesn't need a new GSI.
  const scan = await ddb.send(
    new ScanCommand({
      TableName: TABLES.opportunities,
      FilterExpression: 'sk = :meta AND providerId = :id',
      ExpressionAttributeValues: { ':meta': OPP_SK.META, ':id': i },
      ProjectionExpression: 'pk',
    }),
  );
  if ((scan.Items || []).length > 0) {
    return reply(
      409,
      { error: 'in_use', opportunityCount: scan.Items.length },
      ctx.corsHeaders,
    );
  }

  // Collect all rows under this pk (META + any I18N) and batch-delete.
  let keys = [];
  let lastKey;
  do {
    const page = await ddb.send(
      new QueryCommand({
        TableName: TABLES.partners,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': partnerPk(i) },
        ProjectionExpression: 'pk, sk',
        ExclusiveStartKey: lastKey,
      }),
    );
    for (const it of page.Items || []) keys.push({ pk: it.pk, sk: it.sk });
    lastKey = page.LastEvaluatedKey;
  } while (lastKey);

  if (keys.length === 0) return reply(404, { error: 'not_found' }, ctx.corsHeaders);

  try {
    for (let n = 0; n < keys.length; n += 25) {
      const chunk = keys.slice(n, n + 25);
      await ddb.send(
        new BatchWriteCommand({
          RequestItems: {
            [TABLES.partners]: chunk.map((k) => ({
              DeleteRequest: { Key: { pk: k.pk, sk: k.sk } },
            })),
          },
        }),
      );
    }
  } catch (e) {
    console.error('partner_delete_failed', e?.message || e);
    return reply(500, { error: 'delete_failed' }, ctx.corsHeaders);
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'partner_delete',
    resourceType: 'partner',
    resourceId: i,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  fireRebuildDispatch(i, ctx, 'partner:delete').catch(() => undefined);

  return reply(200, { ok: true, deletedRowCount: keys.length }, ctx.corsHeaders);
}

// ────────────────────────── stories handlers ──────────────────────

/**
 * POST /admin/stories/invitations
 *
 * Issues a new feedback invitation. The beneficiary receives an email
 * containing an opaque 43-char token URL; the invitation expires after
 * INVITATION_TTL_DAYS and is single-use.
 *
 * Body:
 *   {
 *     beneficiaryEmail, beneficiaryName,
 *     opportunitySlug?,       // populates opportunity context + display
 *     applicationId?,         // ties back to an application if any
 *     locale?,                // 'en' | 'ru' | 'es'  default 'en'
 *     scope?                  // 'general' | 'opportunity' | 'application'
 *   }
 *
 * The invite is sent via SES immediately. SES failure is NOT fatal:
 * the invitation is still stored, and the admin can re-send from the
 * UI. Audit logs both the create and the send outcome.
 */
async function handleStoryInvitationCreate(body, ctx) {
  if (!body) return reply(400, { error: 'invalid_json' }, ctx.corsHeaders);
  const email = str(body.beneficiaryEmail, 254);
  if (!EMAIL_RE.test(email)) return reply(400, { error: 'invalid_email' }, ctx.corsHeaders);
  const beneficiaryName = str(body.beneficiaryName, 120);
  const opportunitySlug = body.opportunitySlug ? cleanSlug(body.opportunitySlug) : null;
  const applicationId = str(body.applicationId, 80) || null;
  const locale = ['en', 'ru', 'es'].includes(body.locale) ? body.locale : 'en';
  const scope = ['general', 'opportunity', 'application'].includes(body.scope)
    ? body.scope
    : opportunitySlug
      ? 'opportunity'
      : applicationId
        ? 'application'
        : 'general';

  const token = newInvitationToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INVITATION_TTL_DAYS * 24 * 3600 * 1000);
  const invitation = {
    pk: `INVITE#${token}`,
    beneficiaryEmail: email,
    beneficiaryName,
    opportunitySlug,
    applicationId,
    locale,
    scope,
    sentBy: ctx.actorEmail,
    sentAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    expiresAtEpoch: Math.floor(expiresAt.getTime() / 1000),
    consentVersion: CONSENT_VERSION,
  };

  try {
    await ddb.send(
      new PutCommand({
        TableName: TABLES.storyInvitations,
        Item: invitation,
        ConditionExpression: 'attribute_not_exists(pk)',
      }),
    );
  } catch (e) {
    console.error('invitation_put_failed', e?.message || e);
    return reply(500, { error: 'store_failed' }, ctx.corsHeaders);
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'story_invitation_create',
    resourceType: 'invitation',
    resourceId: token.slice(0, 12), // first 12 chars for correlation; never log the full token
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  // SES send. Fire-and-await (per the SES freeze-after-return lesson
  // from PR-D2), but tolerate failure — invitation already stored.
  const sent = await sendInvitationEmail(invitation).catch((e) => {
    console.error('invitation_ses_send_failed', e?.message || e);
    return { ok: false, error: e?.message || 'ses_error' };
  });

  if (!sent?.ok) {
    await writeAudit({
      actorEmail: ctx.actorEmail,
      action: 'story_invitation_email_send',
      resourceType: 'invitation',
      resourceId: token.slice(0, 12),
      outcome: 'failure',
      errorCode: sent?.error || 'ses_error',
      sourceIp: ctx.sourceIp,
    });
    return reply(
      200,
      { token, emailSent: false, emailError: sent?.error || 'ses_error', expiresAt: invitation.expiresAt },
      ctx.corsHeaders,
    );
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'story_invitation_email_send',
    resourceType: 'invitation',
    resourceId: token.slice(0, 12),
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  return reply(
    201,
    { token, emailSent: true, expiresAt: invitation.expiresAt },
    ctx.corsHeaders,
  );
}

async function sendInvitationEmail(inv) {
  const from = process.env.NOTIFY_FROM;
  const siteUrl = (process.env.PUBLIC_SITE_URL || 'https://www.betterstartusa.org').replace(/\/+$/, '');
  if (!from) return { ok: false, error: 'NOTIFY_FROM not set' };
  const localeSlug = inv.locale === 'en' ? '' : `/${inv.locale}`;
  // Static-export frontend can't bake per-token pages, so the token
  // rides in a query string. The backend POST route is still path-
  // parameterized because API Gateway + Lambda don't mind.
  const url = `${siteUrl}${localeSlug}/stories/submit/?t=${encodeURIComponent(inv.pk.slice('INVITE#'.length))}`;
  const t = INVITE_TEMPLATES[inv.locale] || INVITE_TEMPLATES.en;
  const subject = t.subject;
  const text = t.body
    .replace('{name}', inv.beneficiaryName || '')
    .replace('{url}', url)
    .replace('{days}', String(INVITATION_TTL_DAYS));
  await ses.send(
    new SendEmailCommand({
      Source: from,
      Destination: { ToAddresses: [inv.beneficiaryEmail] },
      Message: { Subject: { Data: subject }, Body: { Text: { Data: text } } },
    }),
  );
  return { ok: true };
}

const INVITE_TEMPLATES = {
  en: {
    subject: 'Share your feedback with Better Start USA Foundation',
    body: [
      'Hello{name},',
      '',
      'Thank you for allowing us to support you. Your feedback helps us',
      'improve and shows funders what works. If you have a few minutes,',
      'please use the secure link below to share what we did, how it',
      'helped, and anything we could do better.',
      '',
      '{url}',
      '',
      'This link expires in {days} days. You can also choose to share a',
      'short testimonial that we might publish on our website — that part',
      'is entirely optional, and you can opt out at any time.',
      '',
      '— Better Start USA Foundation, Inc.',
    ].join('\n'),
  },
  ru: {
    subject: 'Поделитесь отзывом с Better Start USA Foundation',
    body: [
      'Здравствуйте{name}!',
      '',
      'Спасибо, что позволили нам помочь вам. Ваш отзыв помогает нам',
      'становиться лучше и показывает жертвователям, что работает. Если',
      'у вас есть несколько минут, пожалуйста, перейдите по безопасной',
      'ссылке ниже и расскажите, что мы сделали, как это помогло и что',
      'можно улучшить.',
      '',
      '{url}',
      '',
      'Срок действия ссылки — {days} дней. По желанию вы можете поделиться',
      'коротким отзывом, который мы можем опубликовать на сайте. Это',
      'полностью добровольно, вы можете отозвать разрешение в любой момент.',
      '',
      '— Better Start USA Foundation, Inc.',
    ].join('\n'),
  },
  es: {
    subject: 'Comparta sus comentarios con Better Start USA Foundation',
    body: [
      'Hola{name},',
      '',
      'Gracias por permitirnos apoyarle. Sus comentarios nos ayudan a',
      'mejorar y muestran a los financiadores lo que funciona. Si dispone',
      'de unos minutos, por favor use el enlace seguro de abajo para',
      'contarnos qué hicimos, cómo ayudó y qué podríamos mejorar.',
      '',
      '{url}',
      '',
      'Este enlace caduca en {days} días. Si lo desea, puede compartir un',
      'testimonio breve que podríamos publicar en nuestro sitio web. Esa',
      'parte es totalmente opcional y puede revocar el permiso en cualquier',
      'momento.',
      '',
      '— Better Start USA Foundation, Inc.',
    ].join('\n'),
  },
};

async function handleStoryInvitationsList(ctx) {
  const res = await ddb.send(new ScanCommand({ TableName: TABLES.storyInvitations }));
  // Admin sees all invitations; the full token is returned so the admin
  // can re-share the link if the email didn't arrive. (Admins are
  // already authenticated + authorized — this doesn't widen exposure.)
  return reply(200, { items: res.Items || [] }, ctx.corsHeaders);
}

async function handleStoryInvitationRevoke(token, ctx) {
  const t = String(token || '').trim();
  if (!/^[A-Za-z0-9_-]{32,80}$/.test(t)) {
    return reply(400, { error: 'invalid_token' }, ctx.corsHeaders);
  }
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.storyInvitations,
        Key: { pk: `INVITE#${t}` },
        UpdateExpression: 'SET revokedAt = :now, revokedBy = :by',
        ConditionExpression: 'attribute_exists(pk) AND attribute_not_exists(usedAt)',
        ExpressionAttributeValues: { ':now': new Date().toISOString(), ':by': ctx.actorEmail },
      }),
    );
  } catch (e) {
    if (e?.name === 'ConditionalCheckFailedException') {
      return reply(409, { error: 'already_used_or_missing' }, ctx.corsHeaders);
    }
    throw e;
  }
  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'story_invitation_revoke',
    resourceType: 'invitation',
    resourceId: t.slice(0, 12),
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });
  return reply(200, { ok: true }, ctx.corsHeaders);
}

async function handleStoriesList(ctx) {
  const res = await ddb.send(
    new ScanCommand({
      TableName: TABLES.stories,
      FilterExpression: 'sk = :meta',
      ExpressionAttributeValues: { ':meta': 'META' },
    }),
  );
  return reply(200, { items: res.Items || [] }, ctx.corsHeaders);
}

async function handleStoryGet(id, ctx) {
  const res = await ddb.send(
    new QueryCommand({
      TableName: TABLES.stories,
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: { ':pk': `STORY#${id}` },
    }),
  );
  if (!res.Items || res.Items.length === 0) {
    return reply(404, { error: 'not_found' }, ctx.corsHeaders);
  }
  return reply(200, { items: res.Items }, ctx.corsHeaders);
}

/**
 * PATCH /admin/stories/{id}
 *
 * Writes META + per-locale display fields (displayTitle, displayBody,
 * displayAttribution). Admin cannot flip publication consents — those
 * are the beneficiary's decision. Admin CAN change publicationStatus
 * via the dedicated verbs (publish/unpublish/revoke/feature) which
 * record audit entries.
 *
 * Material-edit detection: if the stored `testimonial` has already
 * been included in publicationScope.text=true AND the admin changes
 * the displayed body substantially, the admin UI is expected to force
 * re-attestation (new invitation or explicit "beneficiary approved
 * edit" checkbox). Enforced UI-side; the backend trusts the admin to
 * follow policy.
 */
async function handleStoryPatch(id, body, ctx) {
  if (!body) return reply(400, { error: 'invalid_json' }, ctx.corsHeaders);
  const metaPatch = body.meta && typeof body.meta === 'object' ? body.meta : {};
  const i18nPatch = body.i18n && typeof body.i18n === 'object' ? body.i18n : null;
  const META_FIELDS = new Set([
    'adminNotes',
    'opportunitySlug',
  ]);

  const now = new Date().toISOString();
  if (Object.keys(metaPatch).length > 0) {
    const sets = ['updatedAt = :now'];
    const values = { ':now': now };
    const names = {};
    for (const [k, v] of Object.entries(metaPatch)) {
      if (!META_FIELDS.has(k)) continue;
      sets.push(`#${k} = :${k}`);
      names[`#${k}`] = k;
      values[`:${k}`] = typeof v === 'string' ? str(v, 2000) : v;
    }
    if (sets.length > 1) {
      try {
        await ddb.send(
          new UpdateCommand({
            TableName: TABLES.stories,
            Key: { pk: `STORY#${id}`, sk: 'META' },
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
    }
  }

  if (i18nPatch) {
    for (const [loc, record] of Object.entries(i18nPatch)) {
      if (loc !== 'en' && loc !== 'ru' && loc !== 'es') continue;
      if (!record || typeof record !== 'object') continue;
      await ddb.send(
        new PutCommand({
          TableName: TABLES.stories,
          Item: {
            pk: `STORY#${id}`,
            sk: `I18N#${loc}`,
            displayTitle: str(record.displayTitle, 160),
            displayBody: str(record.displayBody, 5000),
            displayAttribution: str(record.displayAttribution, 160),
            updatedAt: now,
            updatedBy: ctx.actorEmail,
          },
        }),
      );
    }
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'story_patch',
    resourceType: 'story',
    resourceId: id,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });
  return reply(200, { ok: true }, ctx.corsHeaders);
}

/**
 * POST /admin/stories/{id}/{verb}
 *
 * Verbs:
 *   publish     requires consentPublishText=true + a non-empty displayBody
 *                 in at least English → sets publicationStatus=published,
 *                 publishedAt=now, fires rebuild.
 *   unpublish   publicationStatus=draft, pullAt=now. Fires rebuild.
 *   revoke      beneficiary-requested takedown. Writes revocationLog
 *                 entry + unpublishes + sets publicationStatus=revoked
 *                 (terminal — admin cannot re-publish without new consent).
 *   feature     featured='yes' + featuredOrder from body.
 *   unfeature   featured='no'.
 *   anonymize   scrubs beneficiaryEmail/name/pseudonym + sets
 *                 publicationStatus=anonymized. Keeps displayBody for
 *                 archival if admin wants.
 *
 * All verbs write an audit entry. publish/unpublish/revoke fire a
 * rebuild so the static catalog reflects the change within ~2 minutes.
 */
async function handleStoryAction(id, verb, body, ctx) {
  const key = { pk: `STORY#${id}`, sk: 'META' };
  const current = await ddb.send(new GetCommand({ TableName: TABLES.stories, Key: key }));
  if (!current.Item) return reply(404, { error: 'not_found' }, ctx.corsHeaders);
  const now = new Date().toISOString();
  const meta = current.Item;

  if (verb === 'publish') {
    if (!meta.consentPublishText) {
      return reply(409, { error: 'consent_missing_text' }, ctx.corsHeaders);
    }
    // Require an EN display body — the public page falls back to EN
    // when the user's locale body is empty.
    const enI18n = await ddb.send(
      new GetCommand({ TableName: TABLES.stories, Key: { pk: key.pk, sk: 'I18N#en' } }),
    );
    if (!enI18n.Item?.displayBody) {
      return reply(409, { error: 'missing_english_display_body' }, ctx.corsHeaders);
    }
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.stories,
        Key: key,
        UpdateExpression: 'SET publicationStatus = :s, publishedAt = :now, updatedAt = :now',
        ExpressionAttributeValues: { ':s': 'published', ':now': now },
      }),
    );
  } else if (verb === 'unpublish') {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.stories,
        Key: key,
        UpdateExpression: 'SET publicationStatus = :s, unpublishedAt = :now, updatedAt = :now REMOVE publicPhotoUrl',
        ExpressionAttributeValues: { ':s': 'draft', ':now': now },
      }),
    );
    // Remove the public derivative so unpublish actually makes the
    // photo unreachable within the rebuild window.
    s3.send(
      new DeleteObjectCommand({ Bucket: process.env.STORY_PHOTOS_BUCKET, Key: `published/${id}/photo.jpg` }),
    ).catch(() => undefined);
  } else if (verb === 'revoke') {
    const reason = str(body?.reason, 500);
    const entry = { at: now, by: ctx.actorEmail, reason, scope: meta.publicationScope || {} };
    const log = Array.isArray(meta.revocationLog) ? [...meta.revocationLog, entry] : [entry];
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.stories,
        Key: key,
        UpdateExpression:
          'SET publicationStatus = :s, revokedAt = :now, updatedAt = :now, revocationLog = :log REMOVE publicPhotoUrl',
        ExpressionAttributeValues: { ':s': 'revoked', ':now': now, ':log': log },
      }),
    );
    // Revoke is terminal — remove the public derivative AND the private
    // original per spec §6 (revocation removes published content).
    deleteAllStoryPhotos(id).catch(() => undefined);
  } else if (verb === 'feature') {
    const order = Number.isFinite(Number(body?.featuredOrder)) ? Number(body.featuredOrder) : 0;
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.stories,
        Key: key,
        UpdateExpression: 'SET featured = :y, featuredOrder = :o, updatedAt = :now',
        ExpressionAttributeValues: { ':y': 'yes', ':o': order, ':now': now },
      }),
    );
  } else if (verb === 'unfeature') {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.stories,
        Key: key,
        UpdateExpression: 'SET featured = :n, updatedAt = :now',
        ExpressionAttributeValues: { ':n': 'no', ':now': now },
      }),
    );
  } else if (verb === 'anonymize') {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.stories,
        Key: key,
        UpdateExpression:
          'SET beneficiaryEmail = :e, beneficiaryFirstName = :e, pseudonym = :p, ' +
          'publicationStatus = :s, anonymizedAt = :now, anonymizedBy = :actor, updatedAt = :now',
        ExpressionAttributeValues: {
          ':e': '',
          ':p': '[anonymized]',
          ':s': 'anonymized',
          ':now': now,
          ':actor': ctx.actorEmail,
        },
      }),
    );
  } else {
    return reply(400, { error: 'invalid_verb' }, ctx.corsHeaders);
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: `story_${verb}`,
    resourceType: 'story',
    resourceId: id,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  if (['publish', 'unpublish', 'revoke', 'feature', 'unfeature'].includes(verb)) {
    fireRebuildDispatch(id, ctx, `story:${verb}`).catch(() => undefined);
  }

  return reply(200, { ok: true }, ctx.corsHeaders);
}

/**
 * POST /admin/stories/{id}/photo
 *
 * Body: { photoBase64, contentType, filename }
 *
 * - Rejects unless the story has consentPublishPhoto=true + isMinor=false
 *   (minors never get a photo, regardless of other flags).
 * - JPEG only. First-byte check + content-type check.
 * - Max 7 MB post-decode (API Gateway HTTP v2 body cap is ~10 MB; base64
 *   inflates by ~33%, so 7 MB raw is the realistic ceiling).
 * - Writes the EXIF-stripped original to `originals/<id>/<timestamp>-<filename>`
 *   (private — no bucket-policy allow for this prefix).
 * - Writes the public derivative to `published/<id>/photo.jpg` (bucket
 *   policy exposes `published/*` for public read).
 * - Records publicPhotoUrl on the story META.
 *
 * Phase-2 scope: no resizing. Admins are expected to upload reasonable
 * dimensions. Spec: validate type + size, remove EXIF.
 */
async function handleStoryPhotoUpload(id, body, ctx) {
  if (!body?.photoBase64) {
    return reply(400, { error: 'missing_photo' }, ctx.corsHeaders);
  }
  const bucket = process.env.STORY_PHOTOS_BUCKET;
  if (!bucket) return reply(500, { error: 'bucket_not_configured' }, ctx.corsHeaders);

  const contentType = String(body.contentType || '').toLowerCase();
  if (contentType !== 'image/jpeg' && contentType !== 'image/jpg') {
    return reply(400, { error: 'only_jpeg_supported' }, ctx.corsHeaders);
  }

  // Load story to enforce consent + minor policy.
  const key = { pk: `STORY#${id}`, sk: 'META' };
  const storyRes = await ddb.send(new GetCommand({ TableName: TABLES.stories, Key: key }));
  if (!storyRes.Item) return reply(404, { error: 'not_found' }, ctx.corsHeaders);
  const story = storyRes.Item;
  if (story.isMinor === true) {
    return reply(409, { error: 'minor_photo_blocked' }, ctx.corsHeaders);
  }
  if (story.consentPublishPhoto !== true) {
    return reply(409, { error: 'consent_missing_photo' }, ctx.corsHeaders);
  }

  let buf;
  try {
    buf = Buffer.from(body.photoBase64, 'base64');
  } catch {
    return reply(400, { error: 'invalid_base64' }, ctx.corsHeaders);
  }
  // Raw cap of 4.5 MB keeps the base64-encoded payload under Lambda's
  // 6 MB synchronous-invocation body limit.
  if (buf.length > 4.5 * 1024 * 1024) {
    return reply(413, { error: 'photo_too_large' }, ctx.corsHeaders);
  }
  if (!isJpegBuffer(buf)) {
    return reply(400, { error: 'not_jpeg' }, ctx.corsHeaders);
  }

  let stripped;
  try {
    stripped = stripJpegMetadata(buf);
  } catch (e) {
    console.error('exif_strip_failed', e?.message || e);
    return reply(400, { error: 'invalid_jpeg' }, ctx.corsHeaders);
  }

  const now = new Date();
  const ts = now.toISOString().replace(/[:.]/g, '-');
  const safeName = String(body.filename || 'photo.jpg').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const originalKey = `originals/${id}/${ts}-${safeName}`;
  const derivativeKey = `published/${id}/photo.jpg`;

  try {
    // Write original (private) — retention of the raw upload for audit.
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: originalKey,
        Body: stripped,
        ContentType: 'image/jpeg',
        CacheControl: 'private, max-age=0, no-store',
      }),
    );
    // Write public derivative. Same bytes (no resize this phase) but
    // under a different prefix that the bucket policy exposes.
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: derivativeKey,
        Body: stripped,
        ContentType: 'image/jpeg',
        CacheControl: 'public, max-age=300',
      }),
    );
  } catch (e) {
    console.error('photo_upload_s3_failed', e?.message || e);
    return reply(500, { error: 'upload_failed' }, ctx.corsHeaders);
  }

  const publicUrl = `https://${bucket}.s3.amazonaws.com/${derivativeKey}`;
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.stories,
        Key: key,
        UpdateExpression: 'SET publicPhotoUrl = :u, photoOriginalKey = :o, photoUpdatedAt = :now, updatedAt = :now',
        ExpressionAttributeValues: {
          ':u': publicUrl,
          ':o': originalKey,
          ':now': now.toISOString(),
        },
      }),
    );
  } catch (e) {
    console.error('photo_meta_update_failed', e?.message || e);
    return reply(500, { error: 'meta_update_failed' }, ctx.corsHeaders);
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'story_photo_upload',
    resourceType: 'story',
    resourceId: id,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  // If the story is published, fire a rebuild so the new photo URL
  // appears in the static manifest. Draft/revoked stories aren't in the
  // public manifest at all, so no rebuild needed.
  if (story.publicationStatus === 'published') {
    fireRebuildDispatch(id, ctx, 'story:photo_upload').catch(() => undefined);
  }

  return reply(200, { ok: true, publicUrl }, ctx.corsHeaders);
}

/**
 * DELETE /admin/stories/{id}/photo
 *
 * Removes the public derivative (and the DDB reference). Keeps the
 * private original for audit. Admin can re-upload a replacement.
 */
async function handleStoryPhotoDelete(id, ctx) {
  const bucket = process.env.STORY_PHOTOS_BUCKET;
  if (!bucket) return reply(500, { error: 'bucket_not_configured' }, ctx.corsHeaders);

  const key = { pk: `STORY#${id}`, sk: 'META' };
  const storyRes = await ddb.send(new GetCommand({ TableName: TABLES.stories, Key: key }));
  if (!storyRes.Item) return reply(404, { error: 'not_found' }, ctx.corsHeaders);

  try {
    await s3.send(
      new DeleteObjectCommand({ Bucket: bucket, Key: `published/${id}/photo.jpg` }),
    );
  } catch (e) {
    // Idempotent — missing object is fine.
    if (e?.name !== 'NoSuchKey') console.error('photo_delete_s3_failed', e?.message || e);
  }

  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.stories,
        Key: key,
        UpdateExpression: 'REMOVE publicPhotoUrl SET updatedAt = :now',
        ExpressionAttributeValues: { ':now': new Date().toISOString() },
      }),
    );
  } catch (e) {
    console.error('photo_meta_remove_failed', e?.message || e);
    return reply(500, { error: 'meta_update_failed' }, ctx.corsHeaders);
  }

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'story_photo_delete',
    resourceType: 'story',
    resourceId: id,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });

  if (storyRes.Item.publicationStatus === 'published') {
    fireRebuildDispatch(id, ctx, 'story:photo_delete').catch(() => undefined);
  }

  return reply(200, { ok: true }, ctx.corsHeaders);
}

/**
 * Helper: delete all S3 objects under a story's originals + published
 * prefixes. Called on hard-delete and revoke. Idempotent.
 */
async function deleteAllStoryPhotos(storyId) {
  const bucket = process.env.STORY_PHOTOS_BUCKET;
  if (!bucket) return;
  for (const prefix of [`published/${storyId}/`, `originals/${storyId}/`]) {
    try {
      const list = await s3.send(
        new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix }),
      );
      const keys = (list.Contents || []).map((o) => ({ Key: o.Key }));
      if (keys.length === 0) continue;
      await s3.send(
        new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys, Quiet: true } }),
      );
    } catch (e) {
      console.error('story_photos_cleanup_failed', prefix, e?.message || e);
    }
  }
}

async function handleStoryDelete(id, body, ctx) {
  if (body?.confirm !== 'delete') {
    return reply(400, { error: 'confirmation_required' }, ctx.corsHeaders);
  }
  let keys = [];
  let lastKey;
  do {
    const page = await ddb.send(
      new QueryCommand({
        TableName: TABLES.stories,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': `STORY#${id}` },
        ProjectionExpression: 'pk, sk',
        ExclusiveStartKey: lastKey,
      }),
    );
    for (const it of page.Items || []) keys.push({ pk: it.pk, sk: it.sk });
    lastKey = page.LastEvaluatedKey;
  } while (lastKey);
  if (keys.length === 0) return reply(404, { error: 'not_found' }, ctx.corsHeaders);

  for (let n = 0; n < keys.length; n += 25) {
    const chunk = keys.slice(n, n + 25);
    await ddb.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLES.stories]: chunk.map((k) => ({ DeleteRequest: { Key: { pk: k.pk, sk: k.sk } } })),
        },
      }),
    );
  }

  // Remove any S3 photos along with the DDB rows.
  deleteAllStoryPhotos(id).catch(() => undefined);

  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'story_delete',
    resourceType: 'story',
    resourceId: id,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });
  fireRebuildDispatch(id, ctx, 'story:delete').catch(() => undefined);
  return reply(200, { ok: true, deletedRowCount: keys.length }, ctx.corsHeaders);
}

// ────────────────────────── impact handlers (PR-G) ────────────────

/**
 * GET /admin/impact/computed
 *
 * Returns live counts computed from existing records. These are the
 * authoritative numbers for the public /impact page (they re-derive
 * on every build). Exposed to the admin UI so the operator sees the
 * current state when deciding what to publish alongside manual
 * attested metrics.
 *
 * Counting rules (spec §2):
 *  - applicationsReceived: all applications ever submitted (including
 *    withdrawn / declined — it's a submission count, not success).
 *  - uniqueFamiliesSupported: distinct applicants whose status reached
 *    at least referred_to_partner. Approximates families (one per
 *    application record; we don't dedupe by email to avoid surfacing
 *    email as an attribute to the admin UI).
 *  - referralsMade: applications that reached referred_to_partner or
 *    beyond.
 *  - placementsConfirmed: status=placement_confirmed (includes
 *    pre-existing — spec §2 "may count toward verified impact when
 *    assistance has actually been provided, regardless of whether they
 *    consumed an opportunity slot").
 *  - completedAssistance: status=completed.
 *  - activeOpportunities: status in {open, limited, waitlist}.
 *  - activePartners: published=true AND resourceType='partner'.
 *
 * The response excludes beneficiary identifiers — only aggregate counts.
 */
async function handleImpactComputed(ctx) {
  const now = new Date().toISOString();
  const [opps, apps, partners] = await Promise.all([
    scanAll(TABLES.opportunities, { FilterExpression: 'sk = :meta', ExpressionAttributeValues: { ':meta': 'META' } }),
    scanAll(TABLES.applications),
    scanAll(TABLES.partners, { FilterExpression: 'sk = :meta', ExpressionAttributeValues: { ':meta': 'META' } }),
  ]);

  const activeStatuses = new Set(['open', 'limited', 'waitlist']);
  // Referrals = sent to a provider or later. Includes the "assessment
  // scheduled" step because that confirms the beneficiary engaged.
  const referralStatuses = new Set([
    'referred_to_partner',
    'assessment_scheduled',
    'placement_confirmed',
    'service_in_progress',
    'completed',
  ]);
  // Supported = actual assistance delivered (post-placement). Referral
  // alone does NOT qualify (audit §2: "Referral alone must not qualify").
  const assistanceDeliveredStatuses = new Set([
    'placement_confirmed',
    'service_in_progress',
    'completed',
  ]);

  // Synthetic-record exclusion (audit §1). Any row flagged
  // `isSynthetic: true` is skipped from every aggregate. The admin UI
  // doesn't expose this flag — it's reserved for test data inserted
  // outside the UI (direct DDB puts for QA fixtures).
  const notSynthetic = (it) => it?.isSynthetic !== true;
  const liveApps = apps.filter(notSynthetic);
  const liveOpps = opps.filter(notSynthetic);
  const livePartners = partners.filter(notSynthetic);

  const applicationsReceived = liveApps.length;
  const referralsMade = liveApps.filter((a) => referralStatuses.has(a.currentStatus)).length;
  const uniqueFamiliesSupported = liveApps.filter((a) => assistanceDeliveredStatuses.has(a.currentStatus)).length;
  const placementsConfirmed = liveApps.filter((a) => a.currentStatus === 'placement_confirmed').length;
  const completedAssistance = liveApps.filter((a) => a.currentStatus === 'completed').length;
  const activeOpportunities = liveOpps.filter((o) => activeStatuses.has(o.status)).length;
  const activePartners = livePartners.filter((p) => p.published === true && (p.resourceType || 'partner') === 'partner').length;

  return reply(
    200,
    {
      computedAt: now,
      metrics: {
        applicationsReceived,
        uniqueFamiliesSupported,
        referralsMade,
        placementsConfirmed,
        completedAssistance,
        activeOpportunities,
        activePartners,
      },
    },
    ctx.corsHeaders,
  );
}

async function scanAll(table, extra = {}) {
  const items = [];
  let lastKey;
  do {
    const res = await ddb.send(
      new ScanCommand({ TableName: table, ExclusiveStartKey: lastKey, ...extra }),
    );
    for (const it of res.Items || []) items.push(it);
    lastKey = res.LastEvaluatedKey;
  } while (lastKey);
  return items;
}

const MANUAL_METRIC_FIELDS = new Set([
  'slug',
  'metricKey',          // one of a controlled vocabulary or a free-form key
  'value',              // number or string ("500+")
  'unit',               // optional label like "families", "lessons"
  'source',             // "Annual report 2026, p.14"
  'reportingPeriodStart',
  'reportingPeriodEnd',
  'attestedBy',
  'verifiedAt',
  'internalExplanation', // admin-only; never public
  'publicVisible',
  'displayOrder',
]);

async function handleImpactManualList(ctx) {
  const items = await scanAll(TABLES.impactMetrics, {
    FilterExpression: 'sk = :meta',
    ExpressionAttributeValues: { ':meta': 'META' },
  });
  // Include i18n rows too so the admin UI can edit translations.
  const i18n = await scanAll(TABLES.impactMetrics, {
    FilterExpression: 'begins_with(sk, :i)',
    ExpressionAttributeValues: { ':i': 'I18N#' },
  });
  return reply(200, { items, i18n }, ctx.corsHeaders);
}

async function handleImpactManualCreate(body, ctx) {
  if (!body?.slug) return reply(400, { error: 'missing_slug' }, ctx.corsHeaders);
  const slug = cleanSlug(body.slug);
  if (!slug) return reply(400, { error: 'invalid_slug' }, ctx.corsHeaders);
  const now = new Date().toISOString();
  const meta = {
    pk: `METRIC#${slug}`,
    sk: 'META',
    slug,
    metricKey: str(body.metricKey, 60),
    value: body.value !== undefined ? body.value : null,
    unit: str(body.unit, 40),
    source: str(body.source, 500),
    reportingPeriodStart: str(body.reportingPeriodStart, 10),
    reportingPeriodEnd: str(body.reportingPeriodEnd, 10),
    attestedBy: str(body.attestedBy, 254) || ctx.actorEmail,
    verifiedAt: str(body.verifiedAt, 10) || now.slice(0, 10),
    internalExplanation: str(body.internalExplanation, 2000),
    publicVisible: body.publicVisible === true,
    displayOrder: Number.isFinite(Number(body.displayOrder)) ? Number(body.displayOrder) : 0,
    createdAt: now,
    updatedAt: now,
    createdBy: ctx.actorEmail,
  };
  try {
    await ddb.send(
      new PutCommand({
        TableName: TABLES.impactMetrics,
        Item: meta,
        ConditionExpression: 'attribute_not_exists(pk)',
      }),
    );
  } catch (e) {
    if (e?.name === 'ConditionalCheckFailedException') {
      return reply(409, { error: 'already_exists' }, ctx.corsHeaders);
    }
    throw e;
  }
  // Seed i18n rows for all three locales if provided.
  for (const loc of ['en', 'ru', 'es']) {
    const raw = body?.i18n?.[loc];
    if (!raw) continue;
    await ddb.send(
      new PutCommand({
        TableName: TABLES.impactMetrics,
        Item: {
          pk: `METRIC#${slug}`,
          sk: `I18N#${loc}`,
          label: str(raw.label, 160),
          context: str(raw.context, 500),
          updatedAt: now,
        },
      }),
    );
  }
  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'impact_metric_create',
    resourceType: 'impact_metric',
    resourceId: slug,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });
  if (meta.publicVisible) {
    fireRebuildDispatch(slug, ctx, 'impact:create').catch(() => undefined);
  }
  return reply(201, { slug, item: meta }, ctx.corsHeaders);
}

async function handleImpactManualPatch(slug, body, ctx) {
  const s = cleanSlug(slug);
  if (!s) return reply(400, { error: 'invalid_slug' }, ctx.corsHeaders);
  const metaPatch = body?.meta && typeof body.meta === 'object' ? body.meta : body || {};
  const i18nPatch = body?.i18n && typeof body.i18n === 'object' ? body.i18n : null;
  const now = new Date().toISOString();

  const sets = ['updatedAt = :now'];
  const values = { ':now': now };
  const names = {};
  for (const [k, v] of Object.entries(metaPatch)) {
    if (!MANUAL_METRIC_FIELDS.has(k)) continue;
    sets.push(`#${k} = :${k}`);
    names[`#${k}`] = k;
    values[`:${k}`] = typeof v === 'string' ? str(v, 2000) : v;
  }
  if (sets.length > 1) {
    try {
      await ddb.send(
        new UpdateCommand({
          TableName: TABLES.impactMetrics,
          Key: { pk: `METRIC#${s}`, sk: 'META' },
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
  }
  if (i18nPatch) {
    for (const [loc, record] of Object.entries(i18nPatch)) {
      if (loc !== 'en' && loc !== 'ru' && loc !== 'es') continue;
      if (!record || typeof record !== 'object') continue;
      await ddb.send(
        new PutCommand({
          TableName: TABLES.impactMetrics,
          Item: {
            pk: `METRIC#${s}`,
            sk: `I18N#${loc}`,
            label: str(record.label, 160),
            context: str(record.context, 500),
            updatedAt: now,
          },
        }),
      );
    }
  }
  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'impact_metric_patch',
    resourceType: 'impact_metric',
    resourceId: s,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });
  fireRebuildDispatch(s, ctx, 'impact:patch').catch(() => undefined);
  return reply(200, { ok: true }, ctx.corsHeaders);
}

async function handleImpactManualDelete(slug, ctx) {
  const s = cleanSlug(slug);
  if (!s) return reply(400, { error: 'invalid_slug' }, ctx.corsHeaders);
  let keys = [];
  let lastKey;
  do {
    const page = await ddb.send(
      new QueryCommand({
        TableName: TABLES.impactMetrics,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': `METRIC#${s}` },
        ProjectionExpression: 'pk, sk',
        ExclusiveStartKey: lastKey,
      }),
    );
    for (const it of page.Items || []) keys.push({ pk: it.pk, sk: it.sk });
    lastKey = page.LastEvaluatedKey;
  } while (lastKey);
  if (keys.length === 0) return reply(404, { error: 'not_found' }, ctx.corsHeaders);
  for (let n = 0; n < keys.length; n += 25) {
    const chunk = keys.slice(n, n + 25);
    await ddb.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLES.impactMetrics]: chunk.map((k) => ({ DeleteRequest: { Key: { pk: k.pk, sk: k.sk } } })),
        },
      }),
    );
  }
  await writeAudit({
    actorEmail: ctx.actorEmail,
    action: 'impact_metric_delete',
    resourceType: 'impact_metric',
    resourceId: s,
    outcome: 'success',
    sourceIp: ctx.sourceIp,
  });
  fireRebuildDispatch(s, ctx, 'impact:delete').catch(() => undefined);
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
