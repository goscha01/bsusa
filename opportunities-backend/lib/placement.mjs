/**
 * Placement confirm/cancel operations.
 *
 * These touch BOTH the application record AND the opportunity capacity
 * counter atomically via DynamoDB TransactWriteItems. Without the
 * transaction, a crashed Lambda could leave the system in a state where
 * the application is marked "placement_confirmed" but the opportunity
 * capacity didn't decrement, or vice versa — both failure modes cause
 * over-allocation or ghost availability.
 *
 * Invariants enforced:
 *  - `confirmedPlacements <= maxCapacity` (confirm fails if it would overflow)
 *  - `confirmedPlacements >= 0` (cancel fails if already at zero)
 *  - A single application cannot be confirmed twice (dedupe on
 *    `placementConfirmedAt` attribute_not_exists)
 *  - A single application cannot be cancelled without first being confirmed
 *  - Status history is appended inside the same transaction so admin
 *    audits always match the state of the capacity counter
 */

import {
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { ddb, TABLES, OPP_SK, oppPk } from './ddb.mjs';
import { writeAudit } from './audit.mjs';

/**
 * Confirm a placement.
 *
 * @param {object} args
 * @param {string} args.applicationId        — pk value sans `APP#` prefix
 * @param {string} args.opportunitySlug      — opportunity slug
 * @param {number} args.maxCapacity          — authoritative max (looked up by caller)
 * @param {string} args.actorEmail           — admin email (for status history byline)
 * @param {string} [args.note]               — optional admin note stored with history
 * @param {boolean} [args.skipCapacityIncrement]
 *   When true (preexisting-placement path), the application record is
 *   transitioned to `placement_confirmed` but the opportunity's
 *   `confirmedPlacements` counter is NOT incremented. Used by the
 *   admin UI to record families who were referred BEFORE the catalog
 *   existed — those placements already exist in the real world but
 *   should not consume one of the "estimated 2–3 additional families"
 *   slots that the opportunity's announced capacity represents.
 *
 *   The flag is captured in the audit record so operator review can
 *   distinguish counter-affecting confirms from preexisting ones.
 *
 * @returns {Promise<{ok: true} | {ok: false, error: string}>}
 */
export async function confirmPlacement(args) {
  const {
    applicationId,
    opportunitySlug,
    maxCapacity,
    actorEmail,
    note,
    skipCapacityIncrement,
  } = args;
  const now = new Date().toISOString();
  const historyEntry = {
    status: 'placement_confirmed',
    at: now,
    byEmail: actorEmail,
    note: note || undefined,
    preexistingPlacement: skipCapacityIncrement === true ? true : undefined,
  };

  // Application update is identical in both paths. The opportunity
  // update differs: incrementing the counter OR touching nothing but
  // lastAvailabilityUpdate (for audit visibility — admins see "an
  // operation happened against this opportunity").
  const appUpdate = {
    Update: {
      TableName: TABLES.applications,
      Key: { pk: `APP#${applicationId}` },
      UpdateExpression:
        'SET currentStatus = :newStatus, ' +
        'placementConfirmedAt = :ts, ' +
        'preexistingPlacement = :preexisting, ' +
        'statusHistory = list_append(if_not_exists(statusHistory, :empty), :entry)',
      ConditionExpression:
        'attribute_exists(pk) AND ' +
        'attribute_not_exists(placementConfirmedAt) AND ' +
        'currentStatus <> :newStatus',
      ExpressionAttributeValues: {
        ':newStatus': 'placement_confirmed',
        ':ts': now,
        ':entry': [historyEntry],
        ':empty': [],
        ':preexisting': skipCapacityIncrement === true,
      },
    },
  };

  const oppUpdate = skipCapacityIncrement
    ? {
        Update: {
          TableName: TABLES.opportunities,
          Key: { pk: oppPk(opportunitySlug), sk: OPP_SK.META },
          UpdateExpression: 'SET lastAvailabilityUpdate = :ts',
          ConditionExpression: 'attribute_exists(pk)',
          ExpressionAttributeValues: { ':ts': now },
        },
      }
    : {
        Update: {
          TableName: TABLES.opportunities,
          Key: { pk: oppPk(opportunitySlug), sk: OPP_SK.META },
          UpdateExpression:
            'SET confirmedPlacements = if_not_exists(confirmedPlacements, :zero) + :one, ' +
            'lastAvailabilityUpdate = :ts',
          ConditionExpression:
            'attribute_exists(pk) AND ' +
            '(attribute_not_exists(confirmedPlacements) OR confirmedPlacements < :max)',
          ExpressionAttributeValues: {
            ':one': 1,
            ':zero': 0,
            ':max': maxCapacity,
            ':ts': now,
          },
        },
      };

  try {
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [appUpdate, oppUpdate],
      }),
    );
  } catch (e) {
    const code = extractTransactErrorCode(e);
    return { ok: false, error: code };
  }

  // Audit record is written AFTER the transaction succeeds, so an audit
  // entry means the business state actually moved.
  await writeAudit({
    actorEmail,
    action: skipCapacityIncrement
      ? 'placement_confirm_preexisting'
      : 'placement_confirm',
    resourceType: 'application',
    resourceId: applicationId,
    outcome: 'success',
  });

  return { ok: true };
}

/**
 * Cancel a confirmed placement, restoring one unit of capacity.
 *
 * If the application was originally confirmed with
 * `skipCapacityIncrement: true` (preexisting-placement path), the
 * counter is likewise NOT decremented — the opportunity capacity
 * never reflected this placement, so cancelling it does not create
 * room. The caller passes the flag explicitly; the admin handler
 * reads `preexistingPlacement` from the application record and
 * forwards it.
 */
export async function cancelPlacement(args) {
  const {
    applicationId,
    opportunitySlug,
    newStatus,
    actorEmail,
    note,
    wasPreexisting,
  } = args;
  const now = new Date().toISOString();
  const historyEntry = {
    status: newStatus,
    at: now,
    byEmail: actorEmail,
    note: note || undefined,
  };

  const appUpdate = {
    Update: {
      TableName: TABLES.applications,
      Key: { pk: `APP#${applicationId}` },
      UpdateExpression:
        'SET currentStatus = :newStatus, ' +
        'placementCancelledAt = :ts, ' +
        'statusHistory = list_append(if_not_exists(statusHistory, :empty), :entry) ' +
        'REMOVE placementConfirmedAt',
      ConditionExpression:
        'attribute_exists(pk) AND attribute_exists(placementConfirmedAt)',
      ExpressionAttributeValues: {
        ':newStatus': newStatus,
        ':ts': now,
        ':entry': [historyEntry],
        ':empty': [],
      },
    },
  };

  const oppUpdate = wasPreexisting
    ? {
        Update: {
          TableName: TABLES.opportunities,
          Key: { pk: oppPk(opportunitySlug), sk: OPP_SK.META },
          UpdateExpression: 'SET lastAvailabilityUpdate = :ts',
          ConditionExpression: 'attribute_exists(pk)',
          ExpressionAttributeValues: { ':ts': now },
        },
      }
    : {
        Update: {
          TableName: TABLES.opportunities,
          Key: { pk: oppPk(opportunitySlug), sk: OPP_SK.META },
          UpdateExpression:
            'SET confirmedPlacements = confirmedPlacements - :one, ' +
            'lastAvailabilityUpdate = :ts',
          ConditionExpression:
            'attribute_exists(pk) AND ' +
            'attribute_exists(confirmedPlacements) AND ' +
            'confirmedPlacements > :zero',
          ExpressionAttributeValues: {
            ':one': 1,
            ':zero': 0,
            ':ts': now,
          },
        },
      };

  try {
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [appUpdate, oppUpdate],
      }),
    );
  } catch (e) {
    const code = extractTransactErrorCode(e);
    return { ok: false, error: code };
  }

  await writeAudit({
    actorEmail,
    action: wasPreexisting ? 'placement_cancel_preexisting' : 'placement_cancel',
    resourceType: 'application',
    resourceId: applicationId,
    outcome: 'success',
  });

  return { ok: true };
}

/**
 * Non-transactional application-status transition. Used for every state
 * change EXCEPT placement_confirm / cancel (which must be transactional
 * because they touch capacity).
 *
 * Returns ok/error similarly to the transactional ones for a uniform
 * caller API.
 */
export async function setApplicationStatus(args) {
  const { applicationId, fromStatus, toStatus, actorEmail, note } = args;
  const now = new Date().toISOString();
  const historyEntry = {
    status: toStatus,
    at: now,
    byEmail: actorEmail,
    note: note || undefined,
  };

  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.applications,
        Key: { pk: `APP#${applicationId}` },
        UpdateExpression:
          'SET currentStatus = :newStatus, ' +
          'statusHistory = list_append(if_not_exists(statusHistory, :empty), :entry)',
        ConditionExpression:
          'attribute_exists(pk) AND currentStatus = :fromStatus',
        ExpressionAttributeValues: {
          ':newStatus': toStatus,
          ':fromStatus': fromStatus,
          ':entry': [historyEntry],
          ':empty': [],
        },
      }),
    );
  } catch (e) {
    const code = e?.name === 'ConditionalCheckFailedException'
      ? 'status_transition_conflict'
      : 'ddb_error';
    return { ok: false, error: code };
  }

  await writeAudit({
    actorEmail,
    action: 'application_status_update',
    resourceType: 'application',
    resourceId: applicationId,
    outcome: 'success',
  });

  return { ok: true };
}

/**
 * Map a TransactWriteItems error to a stable code used by handlers.
 * AWS returns a `CancellationReasons` array on TransactionCanceledException
 * — we inspect it to distinguish "capacity full" from "already confirmed"
 * from "application not found", because these mean different things to
 * the admin UI.
 */
function extractTransactErrorCode(err) {
  if (err?.name !== 'TransactionCanceledException') {
    return err?.name || 'ddb_error';
  }
  const reasons = err?.CancellationReasons || [];
  // First item in the transaction is the application update, second is
  // the opportunity update. Match on each in order.
  const appReason = reasons[0]?.Code;
  const oppReason = reasons[1]?.Code;
  if (appReason === 'ConditionalCheckFailed') {
    return 'application_state_conflict';
  }
  if (oppReason === 'ConditionalCheckFailed') {
    return 'capacity_conflict';
  }
  return 'transaction_cancelled';
}
