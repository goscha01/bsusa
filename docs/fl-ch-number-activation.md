# Florida CH# activation — operator runbook

**Current status (2026-12-21):** FDACS issued SOC Large Charity registration
**CH150200** to Better Start USA Foundation, Inc. Issue date 2026-12-21,
expiration 2027-12-21. The procedure below was executed on 2026-12-21 and
is retained for next year's renewal / rotation. One correction applied in
the same change: the CloudFormation template previously wired `FL_CH_NUMBER`
only to `AckFn`; it now also flows into `CheckoutFn`, so the CH# appears in
Stripe-rendered receipts too (which read `payment_intent.description` /
`subscription.description` populated by `flDisclosureCompact()`).

Procedure for publishing the Florida Charitable Solicitation Registration
number (CH#) across every donor-facing surface once FDACS issues it.

**Before the CH# is issued the disclosure still renders** (statutory
English text + phone + website). It just omits the trailing
`Florida Registration #CH…` line. The suppression is enforced by a
regex check in both frontend and backend (`/^CH\d{4,}$/`), so a
pending / placeholder value cannot leak out as an official number.

---

## Phase 0 — prerequisites

- [ ] FDACS has mailed or emailed the official CH# (format `CH` + 5+ digits).
- [ ] Repo access with permission to edit GH secrets.
- [ ] AWS CLI credentials for the BSUSA / Geos account (profile defaulting
      to `094396338769`).
- [ ] 5 minutes.

**Do NOT proceed** while the number is still pending or in review. A
pending-application number is not an issued registration — displaying it
as one is a §496.419 misrepresentation risk.

---

## Phase 1 — set the frontend GH secret

```bash
gh secret set NEXT_PUBLIC_FL_CH_NUMBER \
  --repo goscha01/bsusa \
  --body "CH12345"
```

Replace `CH12345` with the actual number (must match `^CH\d{4,}$`).

Trigger a rebuild — any push to `master` picks it up at build time. If no
code change is pending:

```bash
git commit --allow-empty -m "chore: rebuild — publish FDACS CH# in frontend disclosure"
git push origin master
```

GH Actions rebuilds + the CloudFront invalidation in the workflow
propagates in ~1 min. Verify:

```bash
curl -s "https://www.betterstartusa.org/donate/?cb=$(date +%s)" | grep -oE "Florida Registration #CH[0-9]+"
# → Florida Registration #CH12345
```

If the grep returns nothing, the regex rejected your value. Common
causes: lowercase (`ch12345` → accepted — normalized), extra whitespace,
missing `CH` prefix, fewer than 4 digits after `CH`.

---

## Phase 2 — update both CloudFormation stacks

The backend gets the CH# via the `FlChNumber` CFN parameter → Lambda
env var `FL_CH_NUMBER`. Deploy to BOTH test and live stacks so the
disclosure is consistent whichever mode is active.

```bash
aws cloudformation deploy \
  --stack-name bsusa-stripe-test \
  --template-file infra/cloudformation/stripe-backend.yaml \
  --parameter-overrides StripeMode=test \
    LambdaCodeBucket=bsusa-lambda-artifacts-094396338769 \
    SesReplyTo="donations@betterstartusa.org" \
    FlChNumber="CH12345" \
  --capabilities CAPABILITY_NAMED_IAM --region us-east-1 \
  --tags Project=bsusa Env=test

aws cloudformation deploy \
  --stack-name bsusa-stripe-live \
  --template-file infra/cloudformation/stripe-backend.yaml \
  --parameter-overrides StripeMode=live \
    LambdaCodeBucket=bsusa-lambda-artifacts-094396338769 \
    SesReplyTo="donations@betterstartusa.org" \
    FlChNumber="CH12345" \
  --capabilities CAPABILITY_NAMED_IAM --region us-east-1 \
  --tags Project=bsusa Env=live
```

Verify the env var landed:

```bash
aws lambda get-function-configuration \
  --function-name bsusa-donation-ack-live \
  --region us-east-1 \
  --query 'Environment.Variables.FL_CH_NUMBER' --output text
# → CH12345
```

**No Lambda code change is required** for the CH# to take effect — the
disclosure helpers re-read `process.env.FL_CH_NUMBER` on every email /
PDF they render. If the env var is set, the number appears immediately
on the next acknowledgment.

---

## Phase 3 — Stripe dashboard (BSUSA account)

Our checkout session already injects the FL disclosure into
`payment_intent.description` (one-time) and `subscription.description`
(recurring) — both carry the CH# automatically from Phase 2. Nothing to
do here for the per-charge receipt copy.

But Stripe sends a few **account-level** emails you should verify
carry the disclosure manually:

1. **Stripe Dashboard → Settings → Public details**. The "Business name"
   must read exactly `Better Start USA Foundation, Inc.` and the
   address must match the Florida registered agent on file with FDACS.
2. **Settings → Emails → Customer emails**. Toggle any you use ON
   (receipts, failed payments, subscription cancellations). Add this
   footer to the "Email footer" field verbatim:

   ```
   Florida Charitable Solicitation Disclosure (FS §496.411):
   A COPY OF THE OFFICIAL REGISTRATION AND FINANCIAL INFORMATION MAY BE
   OBTAINED FROM THE DIVISION OF CONSUMER SERVICES BY CALLING TOLL-FREE
   WITHIN THE STATE. REGISTRATION DOES NOT IMPLY ENDORSEMENT, APPROVAL,
   OR RECOMMENDATION BY THE STATE.
   1-800-HELP-FLA (1-800-435-7352) | www.FloridaConsumerHelp.com
   Florida Registration #CH12345
   ```

   (Replace `CH12345` with the issued number.)
3. **Settings → Billing → Invoices → Reminders**. If "Send reminders"
   is ON, Stripe sends up-to-3 reminders on unpaid subscription
   invoices. The reminder body is not customizable per-charge, so the
   account-level footer above is what the donor sees — that's why
   Phase 3 step 2 matters.

The BSUSA acknowledgment pipeline (our own email + PDF) carries the
full disclosure independent of Stripe's templates, so a donor is never
in a state where the disclosure is missing from their receipt.

---

## Phase 4 — Update the public registration-details card

`pages/about.tsx` → Leadership / Registration aside shows
`Florida registration: #CH[pending FDACS registration]` today. Update
the i18n string in all three locales:

```bash
# Replace the pending placeholder with the real value across EN/ES/RU.
sed -i 's/#CH\[pending FDACS registration\]/#CH12345/g' \
  locales/en/pages.json locales/es/pages.json locales/ru/pages.json
```

(Or edit `pages.json` → `about.registration.flValue` manually in each
locale. Commit + push.)

---

## Phase 5 — verify end-to-end

- [ ] Reload https://www.betterstartusa.org/donate/ — footer disclosure
      shows `Florida Registration #CH12345` at the end.
- [ ] Reload https://www.betterstartusa.org/about/ — Registration card
      shows the real number, not `[pending …]`.
- [ ] Trigger a test-mode donation. Confirm:
  - BSUSA acknowledgment email includes `Florida Registration #CH12345`
    at the bottom of the FL disclosure block.
  - PDF attachment includes `Florida Registration #CH12345` on the
    disclosure line.
  - Stripe's own receipt email (sent by Stripe, not us) carries the
    account-level footer from Phase 3 step 2.
- [ ] Note the current `donation_backend` test suite result — the
      `flRegistrationNumber` tests now pass with real CH# input:
      `cd donation-backend && npm test`.

---

## Rollback

If the CH# needs to be withdrawn (e.g. issued in error, scrubbed by
FDACS):

1. **Frontend**: `gh secret delete NEXT_PUBLIC_FL_CH_NUMBER --repo goscha01/bsusa` + push empty commit. The disclosure reverts to the no-number form on next build.
2. **Backend**: re-deploy both stacks with `FlChNumber=""` (empty override). The Lambda env var returns `""` and the registration line is suppressed on the next ack.
3. **Stripe**: Dashboard → Settings → Emails → clear or edit the footer.
4. **Public registration card**: revert `pages.json` strings.

The disclosure itself keeps appearing — the law requires the statutory
language to be present on every solicitation. It just stops asserting a
specific registration number.
