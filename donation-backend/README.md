# BSUSA donation backend

Four Lambdas (`checkout`, `webhook`, `session`, `acknowledgment`) + DynamoDB
+ private S3 bucket + SQS queue + DLQ + API Gateway + SES. Test mode only
until FDACS compliance + owner approval.

## Local

```bash
npm ci
```

No local dev server — the Lambdas are deployed and tested against a real
Stripe test account (or the Stripe CLI local webhook forwarder).

## Package + upload

```bash
npm run package   # -> dist.zip
aws s3 cp dist.zip s3://<lambda-artifact-bucket>/donation-backend/latest.zip
```

Then update Lambda code:

```bash
for fn in bsusa-donation-{checkout,webhook,session,ack}-test; do
  aws lambda update-function-code --function-name "$fn" \
    --s3-bucket bsusa-lambda-artifacts-<acct> \
    --s3-key donation-backend/latest.zip --region us-east-1
done
```

## Deploy

See [`../infra/cloudformation/stripe-backend.yaml`](../infra/cloudformation/stripe-backend.yaml)
header for the full owner deploy procedure. The deploy script
[`../scripts/deploy-stripe-test.sh`](../scripts/deploy-stripe-test.sh)
is idempotent and refuses to run against an unexpected AWS account.

## Pipeline

```
browser → /checkout → Stripe Checkout
                          │
Stripe → /webhook ────────┤
                          │
                          ├─ settle to DynamoDB
                          └─ enqueue → SQS → Ack Lambda
                                                │
                                                ├─ load from DynamoDB
                                                ├─ render PDF (pdf-lib)
                                                ├─ put private S3
                                                ├─ send SES email + attachment
                                                └─ write status back to DynamoDB
```

- `donation_completed` GTM event only fires on success page after
  server-side `/session/{id}` verification.
- Ack Lambda retries via SQS visibility timeout; 3 failures → DLQ for
  operator review.
- DLQ messages do NOT auto-retry — an operator must inspect and manually
  re-enqueue (see Admin ops below).

## Webhook events handled

- `checkout.session.completed` — mark completed, record donor email, enqueue ack.
- `checkout.session.expired` / `async_payment_failed` — mark failed with reason.
- `invoice.paid` — record each subscription charge; renewals enqueue ack
  (initial invoice shares the SESSION ack).
- `invoice.payment_failed` — record for operator / future retry comms.
- `customer.subscription.updated` / `deleted` — track status + cancellation.
- `charge.refunded` — record refund (PR C will handle donor notification +
  corrected-ack issuance).

Everything else is acknowledged (via idempotency write) and logged.

Idempotency: every incoming event is `PutItem` with
`ConditionExpression: attribute_not_exists(pk)` on `EVENT#<id>`. Duplicate
deliveries return 200 immediately. Event markers have a 30-day TTL. The
Ack Lambda is separately idempotent at the acknowledgment level: a
conditional UpdateItem on `acknowledgmentStatus` ensures only one SQS
delivery ever generates + sends the PDF per donation record.

## Admin ops — IAM-only, no HTTP

There is no public endpoint for re-issuing acknowledgments or downloading
PDFs. Operators use [`../scripts/ack-admin.sh`](../scripts/ack-admin.sh)
from a shell with AWS credentials for the BSUSA / Geos account.

**Re-send an acknowledgment** (e.g. donor reports lost email):

```bash
./scripts/ack-admin.sh reissue 'SESSION#cs_test_a0...'
./scripts/ack-admin.sh reissue 'INVOICE#in_1ABC...'
```

Enqueues a message onto the ack queue. The Lambda's conditional
`UpdateItem` ensures a previously-issued ack is not regenerated — flip
`acknowledgmentStatus` manually in DDB first if operators intentionally
want a fresh PDF (e.g. a corrected acknowledgment following PR C's
amendment flow).

**Download an existing acknowledgment PDF** for operator review:

```bash
./scripts/ack-admin.sh presign 'SESSION#cs_test_a0...'
# → prints a 15-minute presigned HTTPS URL
```

The URL is short-lived and bucket-level access remains blocked for the
public. The ack Lambda's own role does NOT grant presign capability —
presign is kept off the automated path.

## Retention

Acknowledgment PDFs are retained for 7 years in the private
`bsusa-donation-docs-{env}-{account_id}` bucket (CloudFormation lifecycle
rule `retire-after-7-years`). 7 years is a baseline covering IRS §170
substantiation + typical nonprofit audit retention; Object Lock is
intentionally NOT configured so lawful retention changes are possible.
Change only after CPA + legal sign-off.

## Refunds and subscription cancellation

- **Refunds**: donor requests refund → BSUSA officer processes in Stripe
  dashboard. `charge.refunded` webhook records the refund. PR C adds donor
  notification + corrected-acknowledgment issuance.
- **Subscription cancellation**: donor can self-serve via Stripe's Customer
  Portal (a separate Lambda + page is TBD; for the launch we list a
  mailto fallback on the Donate page).

## Separate records

All donation data lives in `bsusa-donations-test` (and `bsusa-donations-live`
if/when live is enabled). No commingling with any Geos project table.
Cost-allocation tag: `Project=bsusa`.
