# bsusa-opportunities-backend

Lambdas and shared code for the BSUSA Community Opportunities feature.
Three handlers packaged in a single zip, all deployed from one CFN stack
(`infra/cloudformation/opportunities-backend.yaml`):

- **opp-public.mjs** — unauthenticated. Public catalog read + application
  submit.
  - `GET  /public/opportunities`
  - `GET  /public/opportunities/{slug}`
  - `POST /public/opportunities/{slug}/apply`
- **opp-admin.mjs** — behind the Google-OIDC authorizer. CRUD +
  placement transactions + audit.
- **admin-authorizer.mjs** — Lambda authorizer. Verifies Google ID
  tokens using `google-auth-library` and checks the SSM email allowlist.

## Local test

```bash
cd opportunities-backend
npm install
npm test
```

Tests run under `node --test` and avoid AWS SDK calls (they exercise the
pure validators + placement logic by stubbing).

## Deploy

See `scripts/deploy-opportunities-{test,prod}.sh`. The deploy script:

1. Guards against being run against the wrong AWS account.
2. Packages the Lambda zip (`npm run package`).
3. Uploads to the artifact S3 bucket `bsusa-lambda-artifacts-<account-id>`.
4. Deploys the CloudFormation stack `bsusa-opportunities-<env>`.
5. Prints next-step operator actions (SSM param population + GH Actions
   secret).

## SSM parameters consumed

| Parameter | Type | Purpose |
|---|---|---|
| `/bsusa/opp/<env>/notify_to` | SecureString (JSON array) | Internal notification recipients. Overrides CFN default. |
| `/bsusa/opp/<env>/ip_hash_salt` | SecureString | Salt for hashing client IPs in audit + application records. |
| `/bsusa/admin/google_client_id` | SecureString | Google OAuth 2.0 Client ID for /admin authorizer. See [infra/google-oauth-setup-guide.md](../infra/google-oauth-setup-guide.md). |
| `/bsusa/admin/allowlist` | SecureString (JSON array) | Authorized admin email allowlist. Fail-closed when empty. |

## Routing conventions

All routes dispatch inside a single Lambda per concern (public, admin).
API Gateway routes are explicit per HTTP method (`{proxy+}` would be
simpler but HTTP API doesn't give us `ANY`, so each verb gets a Route
resource).

The admin authorizer uses **simple response format** (API Gateway HTTP
v2, `EnableSimpleResponses: true`), returning
`{ isAuthorized: boolean, context: { actorEmail } }`. The admin handler
reads `event.requestContext.authorizer.lambda.actorEmail`.

## Data separation guarantees

- Public reads never expose: `internalNotes`, `statusHistory`,
  applicant `applicant` / `opportunityAnswers` / `consents`,
  admin-only metadata.
- Public write (apply) sanitizes to a fixed field set — unknown fields
  in the client payload are dropped silently before DDB write.
- No medical docs, SSN, or immigration-doc IDs are persisted.
- IP addresses are hashed with an SSM-stored salt before write.

## Idempotency

Public application submission: client generates a UUID as
`idempotencyKey`. DDB PK = `APP#<idempotencyKey>`, write is
`attribute_not_exists(pk)`. Duplicate delivery returns the same id
with `duplicate: true` and does NOT re-notify.

Admin placement operations are transactional via
`TransactWriteItems` and conditional on the application's
`placementConfirmedAt` attribute not existing (confirm) or existing
(cancel). Duplicate confirm/cancel is safe — returns a
`capacity_conflict` or `application_state_conflict` error without
mutating state.
