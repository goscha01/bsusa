# BSUSA donation backend

Two Lambdas (`checkout`, `webhook`) + DynamoDB + API Gateway. Test mode
only until FDACS compliance + owner approval.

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

## Deploy

See [`../infra/cloudformation/stripe-backend.yaml`](../infra/cloudformation/stripe-backend.yaml)
header for the full owner deploy procedure.

## Webhook events handled

- `checkout.session.completed` — mark session as completed, record donor email.
- `checkout.session.expired` / `async_payment_failed` — mark failed with reason.
- `invoice.paid` — record each monthly subscription charge.
- `customer.subscription.updated` / `deleted` — track status + cancellation.
- `charge.refunded` — record refund.

Everything else is acknowledged (via idempotency write) and logged.

Idempotency: every incoming event is `PutItem` with
`ConditionExpression: attribute_not_exists(pk)` on `EVENT#<id>`. Duplicate
deliveries return 200 immediately. Event markers have a 30-day TTL.

## Refunds and subscription cancellation

- **Refunds**: donor requests refund → BSUSA officer processes in Stripe
  dashboard (test mode: `stripe refunds create --charge ...`). The
  `charge.refunded` webhook records the refund here. No donor-facing refund
  UI is in scope for this release.
- **Subscription cancellation**: donor can self-serve via Stripe's Customer
  Portal (a separate Lambda + page is TBD; for the launch we list a
  mailto fallback on the Donate page).

## Separate records

All donation data lives in `bsusa-donations-test` (and `bsusa-donations-live`
if/when live is enabled). No commingling with any Geos project table.
Cost-allocation tag: `Project=bsusa`.
