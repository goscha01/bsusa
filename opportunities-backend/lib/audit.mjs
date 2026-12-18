/**
 * Admin audit log writer. Every admin API call MUST result in an audit
 * entry (success or failure). Entries are keyed by date for efficient
 * day-range queries and expire via DynamoDB TTL after 365 days.
 *
 * The 365-day retention gives a one-year audit window suitable for
 * annual review, grant reporting, and incident forensics. Short enough
 * that stored records don't drift out of relevance to the current
 * roster + processes; long enough to cover the typical audit cycle.
 *
 * Fields explicitly scrubbed: application payload, opportunity i18n body,
 * applicant PII, opportunity slug when sensitive. The writer accepts only
 * a fixed set of scalar fields (actorEmailHash, action, resourceType,
 * resourceId, outcome, errorCode, ipHash). Callers that attempt to
 * pass additional fields silently have them dropped.
 */

import { createHash } from 'node:crypto';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLES } from './ddb.mjs';

const RETENTION_DAYS = 365;

/**
 * @param {object} entry
 * @param {string} entry.actorEmail      — admin's authenticated email
 * @param {string} entry.action          — e.g. 'placement_confirm'
 * @param {string} entry.resourceType    — 'application' | 'opportunity' | 'partner'
 * @param {string} entry.resourceId      — the resource's id/slug
 * @param {'success' | 'failure'} entry.outcome
 * @param {string} [entry.errorCode]     — set when outcome is failure
 * @param {string} [entry.sourceIp]      — raw IP, hashed before write
 */
export async function writeAudit(entry) {
  if (!TABLES.adminAudit) return;
  const now = new Date();
  const ts = now.toISOString();
  const day = ts.slice(0, 10);
  const ttl = Math.floor(now.getTime() / 1000) + RETENTION_DAYS * 86400;
  const actorHash = hashActorEmail(entry.actorEmail);
  // Build the item explicitly with only the allowed fields. This is a
  // defensive copy — if a caller erroneously passes `payload`, `applicant`,
  // or any other field, it's dropped before DDB write.
  const item = {
    pk: `AUDIT#${day}`,
    sk: `${ts}#${actorHash}#${sanitizeAction(entry.action)}`,
    actorEmailHash: actorHash,
    action: sanitizeAction(entry.action),
    resourceType: sanitizeResourceType(entry.resourceType),
    resourceId: sanitizeResourceId(entry.resourceId),
    outcome: entry.outcome === 'success' ? 'success' : 'failure',
    errorCode: entry.errorCode ? String(entry.errorCode).slice(0, 80) : undefined,
    ipHash: entry.sourceIp ? hashIp(entry.sourceIp) : undefined,
    ttl,
  };
  try {
    await ddb.send(new PutCommand({ TableName: TABLES.adminAudit, Item: item }));
  } catch (e) {
    // Audit must never fail a business operation. Log only.
    console.error('audit_write_failed', e?.message || e);
  }
}

function sanitizeAction(v) {
  if (typeof v !== 'string') return 'unknown';
  // Allow alnum + underscore + space + slash + colon so we can include
  // the HTTP method+path for error cases.
  return v.slice(0, 100).replace(/[^\w\s/:.-]/g, '');
}
function sanitizeResourceType(v) {
  if (typeof v !== 'string') return 'unknown';
  return v.slice(0, 40).replace(/[^a-z_-]/gi, '');
}
function sanitizeResourceId(v) {
  if (typeof v !== 'string') return '';
  // Resource ids are opportunity slugs or application idempotency keys —
  // both constrained to alnum + `-` + `_`. Strip anything else so a
  // crafted URL can't smuggle PII into audit records.
  return v.slice(0, 80).replace(/[^A-Za-z0-9_-]/g, '');
}

function hashActorEmail(email) {
  // Not keyed by a salt — actor email is deterministic across audit
  // entries by design so an admin can grep their own history. The hash
  // is only to avoid persisting the raw email verbatim in an
  // easy-to-exfiltrate form if audit records ever escape the table.
  return createHash('sha256').update(email || '').digest('hex').slice(0, 16);
}

function hashIp(ip) {
  const salt = process.env.IP_HASH_SALT || '';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}
