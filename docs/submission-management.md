# BSUSA submission management runbook

The submissions Lambda writes to a single DynamoDB table and sends a
generic SES notification to `info@bsusa.org`. There is no admin dashboard
— this runbook is the operating manual.

- **Table (prod)**: `bsusa-submissions-prod`
- **Region**: `us-east-1`
- **Primary key**: `pk` (string) = `SUBMISSION#<idempotency-key>`
- **Discriminator**: `type` (string) = `apply` | `volunteer` | `partner`
- **Notifications**: generic SES email to `info@bsusa.org`, no personal or
  assessment details in subject/body — review the record in DynamoDB.

Prerequisites: AWS CLI configured with a profile that can read the table
(IAM policy `AmazonDynamoDBReadOnlyAccess` plus `dynamodb:DeleteItem` on the
one table for cleanup). Examples below use `--profile bsusa` — adjust to
your profile name.

## 1. List all submissions

```bash
aws --profile bsusa --region us-east-1 dynamodb scan \
  --table-name bsusa-submissions-prod \
  --select ALL_ATTRIBUTES \
  --max-items 50
```

## 2. Filter by type (participant / volunteer / partner)

```bash
# Participant applications
aws --profile bsusa --region us-east-1 dynamodb scan \
  --table-name bsusa-submissions-prod \
  --filter-expression "#t = :t" \
  --expression-attribute-names '{"#t":"type"}' \
  --expression-attribute-values '{":t":{"S":"apply"}}'

# Volunteers
#   change :t value to "volunteer"
# Partners
#   change :t value to "partner"
```

## 3. Get a specific submission

```bash
aws --profile bsusa --region us-east-1 dynamodb get-item \
  --table-name bsusa-submissions-prod \
  --key '{"pk":{"S":"SUBMISSION#<idempotency-key>"}}'
```

The idempotency key is in the API response `{ "id": "..." }` and in the
`pk` field of every scanned record.

## 4. Export to CSV

Requires [jq](https://jqlang.github.io/jq/) (bundled with Git Bash on
Windows, or `choco install jq`).

```bash
# Apply submissions → CSV (flat columns)
aws --profile bsusa --region us-east-1 dynamodb scan \
  --table-name bsusa-submissions-prod \
  --filter-expression "#t = :t" \
  --expression-attribute-names '{"#t":"type"}' \
  --expression-attribute-values '{":t":{"S":"apply"}}' \
  | jq -r '
    ["id","createdAt","firstName","lastName","email","phone","country","state","city","preferredLanguage","englishProficiency","preferredContact","programs"],
    ( .Items[] | [
        .pk.S, .createdAt.S,
        (.payload.M.firstName.S // ""),
        (.payload.M.lastName.S // ""),
        (.payload.M.email.S // ""),
        (.payload.M.phone.S // ""),
        (.payload.M.country.S // ""),
        (.payload.M.state.S // ""),
        (.payload.M.city.S // ""),
        (.payload.M.preferredLanguage.S // ""),
        (.payload.M.englishProficiency.S // ""),
        (.payload.M.preferredContact.S // ""),
        ([ .payload.M.programs.L[]?.S ] | join(";"))
      ])
    | @csv
  ' > bsusa-apply.csv
```

For volunteer/partner, change the filter value and the jq column list.

## 5. Delete test submissions

```bash
aws --profile bsusa --region us-east-1 dynamodb delete-item \
  --table-name bsusa-submissions-prod \
  --key '{"pk":{"S":"SUBMISSION#<idempotency-key>"}}'
```

Use the `--return-values ALL_OLD` flag to confirm the deleted record.

## 6. SES notifications — verify + troubleshoot

- SES identity to verify **before first deploy**: the `NOTIFY_FROM` address
  (default `noreply@bsusa.org`). Verify via AWS Console → SES → Verified
  identities → Create identity (or `aws ses verify-email-identity`).
- While SES is in **sandbox mode**, you must also verify `info@bsusa.org`
  as a recipient. Request production access when ready to remove that
  restriction.
- **Expected subject**: `New BSUSA apply submission` (or `volunteer` /
  `partner`).
- **Expected body**: single generic paragraph + timestamp. Zero personal or
  assessment detail.
- **Delivery log**: CloudWatch Logs → `/aws/lambda/bsusa-submissions-prod`.
  Any SES failure logs `ses_send_failed` with the AWS error message; the
  submission still persists to DynamoDB.
- **Not receiving email?** Common causes:
  1. SES identity not verified in the correct region (us-east-1).
  2. Message filtered as spam — check Google Workspace Admin → Email Log Search.
  3. SES in sandbox + recipient not verified → email silently rejected.

## 7. Data retention

- Apply/volunteer/partner submissions are retained until manually deleted.
- Recommend quarterly review: export any older-than-24-months records to
  CSV archive, then delete from the live table.
- There is no participant-facing "delete my data" workflow in this release;
  requests go to `info@bsusa.org` and are handled manually via step 5 above.

## 8. Backups

- Point-in-time recovery is enabled on the table (see
  `infra/cloudformation/submissions-backend.yaml`). You can restore to any
  point in the last 35 days via the DynamoDB console.
- The table is `DeletionPolicy: Retain` in CloudFormation, so stack delete
  will NOT remove it.
