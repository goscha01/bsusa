# Phase 1 — Production Acceptance Report

> Prepared 2026-12-18 03:45 UTC after merging PRs #19–22 and deploying
> `bsusa-opportunities-prod` to the Geos AWS account (`094396338769`).
>
> **SwimRight remains in `coming_soon` status.** The opportunity will
> not accept applications until the operator explicitly approves
> activation after completing the Google OAuth setup and reviewing the
> end-to-end workflow in the admin UI.

## 1. Production URLs

| Surface | URL |
|---|---|
| Public site | https://www.betterstartusa.org |
| Public catalog | https://www.betterstartusa.org/opportunities/ |
| SwimRight detail (EN) | https://www.betterstartusa.org/opportunities/adaptive-swimming/ |
| SwimRight detail (RU) | https://www.betterstartusa.org/ru/opportunities/adaptive-swimming/ |
| SwimRight detail (ES) | https://www.betterstartusa.org/es/opportunities/adaptive-swimming/ |
| Admin interface | https://www.betterstartusa.org/admin/ |
| Opportunities API (prod) | https://oh2oruz2pa.execute-api.us-east-1.amazonaws.com |

## 2. Production backend

**CloudFormation stack**: `bsusa-opportunities-prod` (us-east-1).

| Resource | Name |
|---|---|
| Opportunities table | `bsusa-opportunities-prod` |
| Applications table | `bsusa-opp-applications-prod` |
| Partners table | `bsusa-partners-prod` |
| Admin audit table | `bsusa-admin-audit-prod` (TTL: 365 days) |
| Public Lambda | `bsusa-opp-public-prod` (Node 22, 512 MB) |
| Admin Lambda | `bsusa-opp-admin-prod` (Node 22, 512 MB) |
| Authorizer Lambda | `bsusa-admin-authorizer-prod` (Node 22, 256 MB) |
| HTTP API | `bsusa-opportunities-api-prod` (CORS pinned, 10 req/s + 20 burst) |

**Authorizer**: zero-TTL (every admin request re-verifies the Google ID
token). Allowlist refresh interval ≤ 60s after SSM write.

## 3. Verification results

### 3.1 Code-level + CI

| | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| `(cd opportunities-backend && npm test)` | 34/34 pass |
| `node scripts/validate-translations.mjs` | 0 required issues |
| `npm run build` | 55 static routes (7 admin + 6 opportunity + 42 existing) |
| CI on PRs #19, #20, #21, #22 | all green before merge |
| CI deploys on master after each merge | 4/4 successful |

### 3.2 Backend (AWS integration, test env)

| | Result |
|---|---|
| GET /public/opportunities (list) | 200 ✓ |
| GET /public/opportunities/{slug} | 200 ✓ |
| POST /public/opportunities/{slug}/apply — coming_soon | 409 `applications_disabled` ✓ |
| POST apply — open / closed / expired | 200 / 409 / 409 ✓ |
| Honeypot | silent 200, no DDB write ✓ |
| Duplicate idempotency key | 200 `duplicate: true` ✓ |
| Admin without bearer | 401 ✓ |
| Admin with bogus bearer | 403 (authorizer rejected) ✓ |
| Placement confirm (TransactWriteItems) | atomic, status + counter together ✓ |
| Double-confirm | 409 `application_state_conflict` ✓ |
| Capacity exhaustion | 409 `capacity_conflict` ✓ |
| Concurrent confirm, capacity=1 | 1 success + 1 conflict, no over-allocation ✓ |
| Placement cancel | capacity restored ✓ |
| Admin-create (admin-attestation consent) | application created with `source: admin-attestation` + `createdByAdmin: true` ✓ |
| Admin-create with `markAsPreexisting + initialStatus=referred_to_partner` | application in `referred_to_partner`, `preexistingPlacement: true`, counter unchanged ✓ |
| Placement confirm on preexisting record | automatically skips capacity increment (sticky flag) ✓ |
| Audit records | zero payload, correct action labels including `_preexisting` variants ✓ |

### 3.3 Backend (prod smoke)

```
curl -i https://oh2oruz2pa.execute-api.us-east-1.amazonaws.com/public/opportunities/adaptive-swimming
→ 200, SwimRight META + I18N (en/ru/es)

curl -i https://oh2oruz2pa.execute-api.us-east-1.amazonaws.com/admin/opportunities
→ 401 Unauthorized
```

### 3.4 Existing functionality unaffected

```
https://www.betterstartusa.org/           → 200
https://www.betterstartusa.org/donate/    → 200 (GTM bootstrap present)
https://www.betterstartusa.org/apply/     → 200
https://www.betterstartusa.org/ru/apply/  → 200
https://www.betterstartusa.org/volunteer/ → 200
https://www.betterstartusa.org/partners/  → 200
```

Donation + submissions Lambdas: LastModified timestamps all predate
this deploy (Dec 14–16). No changes to Stripe stack, no modification
to donation tables, no touching of submissions table.

### 3.5 Analytics privacy — production Playwright verification

Three scenarios run against the live production domain:

```
=== Scenario A: direct /opportunities/adaptive-swimming/ ===
Live availability fetch to backend fired: true
Blocked-host hits on this page: 0

=== Scenario B: homepage → opportunity (boundary crossing) ===
Blocked-host hits on homepage (GTM should load here): 8
Hits originating from opportunity page after boundary cross: 0

=== Scenario C: opportunity → donate (referrer strip) ===
document.referrer on donate: https://www.betterstartusa.org/
Referrer is origin-only: true
```

Interpretation:
- Opportunity page: 0 requests to `googletagmanager.com`,
  `google-analytics.com`, `analytics.google.com`, `doubleclick.net`,
  `googleadservices.com`, `googlesyndication.com`.
- Boundary crossing: the hard-nav guard forces a full page load.
  After the crossing, zero tracking requests originate from the
  opportunity page.
- Referrer: when leaving an opportunity page, the destination's
  `document.referrer` is origin-only — the opportunity URL is NOT
  transmitted as a referrer to GA4 on the next page.

The in-test 7/7 Playwright run on local build (PR-D) covered the full
scenario set; production verification covers the critical three.

### 3.6 Baked HTML inspection (prod)

```
Title: Free Adaptive Swimming Lessons for Children with Autism — Better Start USA
Meta referrer: origin
OG title: Free Adaptive Swimming Lessons for Children with Autism — Better Start USA
GTM loader present?: false
Hreflang alternates: 4 (en, ru, es, x-default)
API URL baked into opportunity JS bundle: ✓ oh2oruz2pa.execute-api...
```

## 4. Pre-existing SwimRight family — recorded

Per amendment §4, the family already referred to SwimRight was recorded
in prod via admin-create with:

```json
{
  "opportunitySlug": "adaptive-swimming",
  "markAsPreexisting": true,
  "initialStatus": "referred_to_partner",
  "note": "Family referred to SwimRight before the opportunity catalog launched. Placement and lesson commencement not yet confirmed. Update applicant contact fields when provider confirms acceptance."
}
```

Application id: `426851ed-b572-457c-a960-13a216324215`

DynamoDB state (prod):

| Field | Value |
|---|---|
| currentStatus | `referred_to_partner` |
| preexistingPlacement | `true` (sticky — future confirm skips capacity) |
| createdByAdmin | `true` |
| createdByAdminEmail | `sayapingeorge@gmail.com` (attestation record) |
| placementConfirmedAt | `None` (not yet confirmed per amendment §4) |

Opportunity counter remained at `confirmedPlacements: 0`, `maxCapacity: 3` —
announced capacity preserved. When the provider confirms acceptance and
the operator uses "Confirm placement" in the admin UI, the sticky
`preexistingPlacement` flag will automatically force
`skipCapacityIncrement`, protecting the announced 2–3 slots regardless
of which admin confirms and whether they remember to check the
pre-existing option.

**Operator follow-up**: when the provider confirms the family's
schedule, update the applicant contact fields (name, email, phone)
through the admin UI's application detail view.

## 5. Remaining operator actions

### 5.1 Google OAuth setup (required before admin interface functions)

Follow the detailed guide in [infra/google-oauth-setup-guide.md](google-oauth-setup-guide.md).
Summary:

- **Google Cloud project**: create under the BSUSA Google Workspace
  organization (Internal consent). Reuse an existing Cloud project if
  one is already attached to the Workspace org.
- **OAuth client type**: Web application.
- **Authorized JavaScript origin**: `https://www.betterstartusa.org`.
- **Authorized redirect URIs**: none (GIS browser flow — no redirect).
- **SSM parameters** (create both, SecureString, us-east-1):
  - `/bsusa/admin/prod/google_client_id` ← paste the full
    `<digits>-<base32>.apps.googleusercontent.com` string
  - `/bsusa/admin/prod/allowlist` ← JSON array of authorized emails,
    e.g. `["president@betterstartusa.org"]`
- **Authorized administrator email**: the dedicated BSUSA Workspace
  account for the president (NOT a personal Gmail). If the Workspace
  account doesn't exist yet, provision it before populating the
  allowlist.
- **GitHub Actions secret**:
  `gh secret set NEXT_PUBLIC_GOOGLE_CLIENT_ID -R goscha01/bsusa -b '<client-id>.apps.googleusercontent.com'`
- Trigger a frontend rebuild after setting the secret:
  `gh workflow run deploy.yml --ref master -f confirm=deploy`

Until this is complete, `/admin/` loads but the sign-in panel shows
"Not yet configured".

### 5.2 Admin workflow verification (operator)

After Google OAuth is active, verify the full flow by signing in at
https://www.betterstartusa.org/admin/ and confirming:

1. Overview page loads with counts (1 opportunity, 1 application, 1
   partner).
2. Opportunities page shows SwimRight with status `coming_soon`.
3. Create a throwaway test opportunity (e.g. slug `test-opportunity`,
   status `draft`) to verify create-from-scratch works end-to-end.
   Delete it via `aws dynamodb delete-item` afterward if DynamoDB
   admin-delete isn't wired yet (Phase 2 ships that).
4. Applications page shows the pre-existing SwimRight family record.
5. Open the SwimRight application detail; verify applicant placeholder
   fields can be updated and status transitions work.
6. Partners page shows SwimRight Academy Miami; verify
   primaryContactEmail can be edited.
7. Audit page shows the `application_create_admin_preexisting` entry.

### 5.3 Confirm SES deliveries from prior test runs

During PR-C verification I routed test SES emails to
`sayapingeorge@gmail.com`:
- Internal notification: subject `New opportunity application —
  adaptive-swimming — ref integ-ses-smoke-...`
- Applicant confirmation: subject `We received your interest in Free
  Adaptive Swimming Lessons for Children with Autism`

Please confirm both arrived (check spam folder if not in inbox). If
either didn't arrive, flag before activating SwimRight.

### 5.4 SwimRight production activation (do NOT run until approved)

Full activation sequence (step-by-step):

1. Sign in to `/admin/` with the authorized Workspace account.
2. In the admin UI, submit one synthetic test application via the
   public form at `/opportunities/adaptive-swimming/` (or admin
   manual-create for a controlled test). Verify:
   - Internal notification email arrives at `info@betterstartusa.org`
     (reference id only, no payload)
   - Applicant confirmation arrives at the applicant's email
   - Application appears in the admin UI
3. Delete the synthetic test application via
   `aws dynamodb delete-item` (operator — PR-E / Phase-2 ships a
   delete button).
4. In the admin UI, navigate to Opportunities → adaptive-swimming,
   click "Publish as Open" (or "Publish as Limited" given the
   estimated 2–3 slot capacity).
5. Verify the public opportunity page now shows "Accepting
   applications" and renders the application form.
6. Announce externally.

## 6. Actual AWS operating costs

Month-to-date for the Geos AWS account (us-east-1), 2026-12-01 through
2026-12-18: **$5.93 blended USD**.

That is the WHOLE account including Stripe stack, submissions stack,
donation stack, CloudFront, S3, Route 53. The opportunities stack
contributes a small fraction:

- 4 DynamoDB tables on-demand — minimal reads/writes so far
- 3 Lambdas (public + admin + authorizer) — invoked only during
  integration testing today
- 1 HTTP API — same
- CloudWatch logs retention — negligible

The estimated **$1/mo opportunity-stack marginal cost** from the
pre-implementation plan ([infra/community-opportunities-plan.md §9](community-opportunities-plan.md))
is consistent with early observation. First full month figures will be
available after 2027-01-01.

## 7. Known limitations

1. **Google OAuth not yet provisioned.** Admin interface is deployed
   but inaccessible until operator completes §5.1. Public application
   submission works today without this; it's a hard requirement for
   admin workflow.
2. **No SES event-destination wired up.** We rely on SES send-statistics
   (0 bounces/complaints/rejects) and Lambda-log absence-of-errors to
   infer delivery. Wiring SES to SNS for per-message delivery
   notifications is a Phase-2 operational improvement.
3. **No admin delete button for applications or opportunities.**
   DynamoDB `delete-item` via CLI is the Phase-1 workaround (operator
   action). PR-E / Phase 2 adds UI delete.
4. **Light-touch i18n editor for opportunities.** Admin can edit the
   localized TITLE in each language; full body editor (summary,
   description, eligibility) comes in Phase 2. Today, non-title
   localized content changes require a code commit to the locale JSON.
5. **No automated rebuild trigger from the admin UI.** When the admin
   publishes a new opportunity, the status change is live immediately
   (public API reflects it), but the static opportunity detail HTML
   must be regenerated by the next git push to master. For Phase 1
   this is fine because SwimRight is the only opportunity and its HTML
   is already baked. Future opportunities require a code commit
   through PR-E or later.
6. **Partner profiles not yet published.** The partners DDB record
   stores contact info but the public `/partners/` page continues to
   show only the existing partnership-recruitment content. Public
   partner directory ships in PR-E.
7. **Pre-existing family's applicant contact fields are placeholders.**
   The "[Pre-existing] SwimRight family" record has empty email + phone.
   Operator should update them in the admin UI once the provider
   confirms acceptance (handled via application detail → applicant
   fields; Phase-2 adds an edit button — for now update via
   `aws dynamodb update-item`).
8. **`NEXT_PUBLIC_GOOGLE_CLIENT_ID` GH secret not set.** Added to the
   deploy workflow so once operator adds the secret and triggers a
   rebuild, the admin sign-in button activates. Secret name in GH:
   `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.

## 8. Phase-2 queue (await operator approval + Phase 1 operational)

- **PR-E**: Partners + Community Resources public directory.
- **PR-F**: Beneficiary feedback + success stories.
- **PR-G**: Verified impact metrics + homepage integration.

Each of these is independently deployable and does not block the other.

---

**Phase 1 is production-ready pending the operator actions in §5.
SwimRight remains in `coming_soon` until explicit operator approval.**
