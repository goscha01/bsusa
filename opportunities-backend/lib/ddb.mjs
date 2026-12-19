/**
 * Shared DynamoDB document client. Reuse one client instance per container
 * cold start so AWS SDK connection pools are warm across handler
 * invocations.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

const base = new DynamoDBClient({});

export const ddb = DynamoDBDocumentClient.from(base, {
  marshallOptions: {
    // DynamoDB rejects undefined values with an obscure error at the SDK
    // marshall layer. For optional fields we prefer to omit the attribute
    // entirely rather than write a sentinel, so always strip undefineds.
    removeUndefinedValues: true,
    // Treat empty strings as valid values — DDB supports them since 2020
    // and the application form validates non-empty before sending, so an
    // empty string here means "user left the optional field blank". The
    // alternative (convertEmptyValues: true → NULL) breaks GSI projections
    // on currentStatus.
    convertEmptyValues: false,
  },
});

/** Table names resolved from Lambda env vars. */
export const TABLES = {
  opportunities: process.env.OPPORTUNITIES_TABLE || '',
  applications: process.env.APPLICATIONS_TABLE || '',
  partners: process.env.PARTNERS_TABLE || '',
  adminAudit: process.env.ADMIN_AUDIT_TABLE || '',
  stories: process.env.STORIES_TABLE || '',
  storyInvitations: process.env.STORY_INVITATIONS_TABLE || '',
  impactMetrics: process.env.IMPACT_METRICS_TABLE || '',
};

/** Keys used inside the opportunities table. */
export const OPP_SK = {
  META: 'META',
  FORM: 'FORM',
  i18n: (loc) => `I18N#${loc}`,
};

export function oppPk(slug) {
  return `OPP#${slug}`;
}

export function appPk(idempotencyKey) {
  return `APP#${idempotencyKey}`;
}

export function partnerPk(id) {
  return `PARTNER#${id}`;
}
