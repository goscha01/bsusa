/**
 * Admin audit log writer. Every admin API call MUST result in an audit
 * entry (success or failure). Entries are keyed by date for efficient
 * day-range queries and expire via DynamoDB TTL after 90 days.
 *
 * Fields explicitly scrubbed: application payload, opportunity i18n body,
 * any PII beyond the actor's email + resource id.
 */

import { createHash } from 'node:crypto';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLES } from './ddb.mjs';

const RETENTION_DAYS = 90;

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
  try {
    await ddb.send(
      new PutCommand({
        TableName: TABLES.adminAudit,
        Item: {
          pk: `AUDIT#${day}`,
          sk: `${ts}#${actorHash}#${entry.action}`,
          actorEmailHash: actorHash,
          action: entry.action,
          resourceType: entry.resourceType,
          resourceId: entry.resourceId,
          outcome: entry.outcome,
          errorCode: entry.errorCode,
          ipHash: entry.sourceIp ? hashIp(entry.sourceIp) : undefined,
          ttl,
        },
      }),
    );
  } catch (e) {
    // Audit must never fail a business operation. Log only.
    console.error('audit_write_failed', e?.message || e);
  }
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
