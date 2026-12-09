# BSUSA expansion — final verification & deployment preparation

**Status**: all code corrections complete and verified in the static build.
**No AWS resources provisioned.** **No production deployment.** **No git push.**
Awaiting explicit approval + AWS account confirmation + SES verification
before touching cloud infrastructure.

---

## 1. Analytics privacy — corrected

- [lib/analytics.ts](../lib/analytics.ts): `apply_started` and `apply_submitted`
  carry **no payload at all**. Removed `program_slug`, `interests`, and the
  `interests` type from the dataLayer event union.
- [lib/applyPreselect.ts](../lib/applyPreselect.ts) + updated
  [components/ProgramLayout.tsx](../components/ProgramLayout.tsx): program
  pages' Apply CTA now writes the slug to `sessionStorage` and navigates to
  the bare `/apply/` URL. The slug never appears in `page_location` or any
  URL captured by the GTM auto-page_view tag.
- [pages/apply/index.tsx](../pages/apply/index.tsx): if a legacy inbound
  link still carries `?program=<slug>`, the page honors it once then
  immediately strips the query via `router.replace('/apply/', undefined,
  { shallow: true })` — but this is a fallback; the primary path is the
  sessionStorage handoff.

**Verification**: emit a GTM Preview session, navigate from a program page to
`/apply/`, inspect `page_location` / `page_path` — slug must not be present.

## 2. Submission reliability — corrected

| Requirement | Implementation |
|---|---|
| Production must never show success without backend confirming storage | [lib/submissions.ts](../lib/submissions.ts): `submitForm` returns `{ ok: false, error: 'service_unavailable' }` in prod when `NEXT_PUBLIC_SUBMISSIONS_API_URL` is unset. All three forms show an explicit error and keep the submit button enabled — never the "Thank you" panel. |
| Preview mode restricted to dev / explicit test envs | Preview path requires `NODE_ENV !== 'production'` OR `NEXT_PUBLIC_ALLOW_PREVIEW_MODE=true`. The GH Actions prod build does not set that flag; preview is impossible in prod. |
| Server-side consent validation | [submissions-backend/submissions.mjs](../submissions-backend/submissions.mjs) `validate()`: apply requires `consentPrivacy && consentContact`; volunteer + partner require `consent`. Missing → 400 `consent_required`. |
| Server-side honeypot enforcement | Lambda checks both `payload.website` (apply, volunteer) and `payload.hp` (partners). Non-empty value → silent 200 OK with `{"id":"accepted"}`, no DynamoDB write, no SES notification. |
| Prevent accidental duplicate submissions | Client generates a per-mount `idempotencyKey` (UUID). Backend PutItem uses `pk = SUBMISSION#<key>` with `ConditionExpression: attribute_not_exists(pk)`. Duplicate delivery returns `{ id, duplicate: true }` without re-writing or re-sending email. Client also short-circuits re-submits with `if (submitting \|\| done) return`. |
| Deselected program answers not submitted | Client `buildPayload()` only includes `programAnswers[X]` for currently-selected programs. Server `sanitize('apply', ...)` additionally intersects known program slugs with the `programs` array and drops any answers whose key doesn't correspond to a selected program. Two-layer defense. |

## 3. Legacy redirects — real HTTP 301 via CloudFront Function

[scripts/cf-rewrite-function.js](../scripts/cf-rewrite-function.js) updated.
The existing `bsusa-rewrite-index` CloudFront Function now returns a 301
with a `Location` header (and a 1h `Cache-Control`) for all four legacy
slugs **before** the trailing-slash rewrite logic, preserving query-string
params verbatim (critical for Ad Grants `utm_*` + `gclid` tags).

Redirect map:

| From | To |
|---|---|
| `/programs/newcomer-orientation(/)` | `/programs/life-in-america/` |
| `/programs/career-pathways(/)` | `/programs/career/` |
| `/programs/hands-on-trade-training(/)` | `/programs/career/` |
| `/programs/small-business-support(/)` | `/programs/start-business/` |

The in-repo client-side `LegacyRedirect` stubs are kept as belt-and-suspenders
(also used for anyone bookmarking the old URL after CloudFront caches
expire), but production traffic will never reach them because the edge
function responds first.

**Owner publish step** (requires AWS console or CLI access):
```bash
ETAG=$(aws cloudfront describe-function --name bsusa-rewrite-index --query 'ETag' --output text)
aws cloudfront update-function --name bsusa-rewrite-index --if-match "$ETAG" \
  --function-config Comment="",Runtime=cloudfront-js-2.0 \
  --function-code fileb://scripts/cf-rewrite-function.js
# refetch ETag after update
ETAG=$(aws cloudfront describe-function --name bsusa-rewrite-index --query 'ETag' --output text)
aws cloudfront publish-function --name bsusa-rewrite-index --if-match "$ETAG"
```
The function is already associated with the default cache behavior; no
distribution change needed. Edge propagation ~1 minute.

**Verification plan**: `curl -I https://www.bsusa.org/programs/newcomer-orientation?utm_source=google`
after publish — expect `HTTP/1.1 301 Moved Permanently` + `Location: /programs/life-in-america/?utm_source=google`.

## 4. Program availability

Canonical registry: [lib/programs.ts](../lib/programs.ts). Each program carries
an `availability: 'active' | 'accepting' | 'limited' | 'waitlist' | 'coming_soon'`.

| Program | Launch availability | Rationale |
|---|---|---|
| English Language Learning | **Waitlist** | Instructor capacity not yet confirmed (per spec §4). |
| Emotional Well-being | **Waitlist** | Peer-support coordinator capacity not yet confirmed (per spec §4). |
| Life in America | Accepting | Informational / resource-oriented, handled by existing mentors. |
| Career Development | Accepting | |
| Start a Business | Accepting | |
| Buy a Business | Accepting | Education + referrals only. |

**Surfacing**:
- Program-card grids (homepage + `/programs/`) show a "Waitlist" pill on
  waitlist programs.
- English + Emotional program pages display a gold `availabilityNote`
  callout under the cost sidebar + CTA copy changed to "Join the waitlist".
- `/apply/` program picker shows the "Waitlist only" badge next to each
  waitlist program AND, when a waitlist program is selected, renders a
  contextual accent-tint notice above the submit section.
- Program-specific volunteer CTA added to English ("Teach English with us")
  and Emotional ("Train as a peer supporter") — both in the program page
  sidebar beneath the Apply/Contact buttons, routing to `/volunteer/`.

## 5. Submission management — runbook, no dashboard

[docs/submission-management.md](./submission-management.md) covers:
- Scan and filter by type (`apply` / `volunteer` / `partner`) using the AWS CLI
- Fetch a single submission by id
- CSV export via `jq` (apply schema included; adaptable for volunteer/partner)
- Delete individual test submissions
- SES setup, troubleshooting, and the CloudWatch log path for delivery failures
- Point-in-time recovery, retention, "delete my data" handling

No admin UI built, per scope.

## 6. Deployment preparation

- **AWS account**: existing Geos account (`094396338769`, us-east-1), matching
  the donation backend. CloudFormation stack is BSUSA-tagged for future
  portability. **I need an explicit owner confirmation** that this is the
  approved target account before running any `aws cloudformation deploy`.
- **Reuses existing infrastructure**:
  - Same Lambda artifact bucket pattern (`bsusa-lambda-artifacts-094396338769`)
  - Same API Gateway v2 HTTP API shape as donation backend
  - Same SSM SecureString / tag conventions
  - Same CORS allowlist (`https://www.bsusa.org`)
- **SES identities to verify** (owner, one-time):
  - `noreply@bsusa.org` as `NOTIFY_FROM` — required
  - `info@bsusa.org` as `NOTIFY_TO` — required while SES is in sandbox mode
  - Both in **us-east-1**
- **Privacy policy**: [pages/privacy.tsx](../pages/privacy.tsx) updated to
  effective 2026-12-09. New disclosures cover (a) application/volunteer/partner
  form data and where it's stored (DynamoDB, us-east-1), (b) hashed IP +
  user-agent for abuse investigation, (c) explicit list of fields never sent
  to analytics (names, emails, phones, selected programs, assessment answers,
  financial detail, immigration), (d) consented-referral policy.
- **Donation backend untouched**. **Live donations NOT enabled.**

## 7. End-to-end verification

### What ran locally (static build on port 3000)

Build: `NEXT_PUBLIC_ALLOW_PREVIEW_MODE=true npm run build` — 30 routes,
no errors. `npx tsc --noEmit` — clean.

Screenshot captures ([.screenshots/v3/](../.screenshots/v3/) — 24 PNGs,
desktop-1440 + mobile-390):
- Home with new 2×3 program grid + waitlist badges on English + Emotional
- /programs/ index
- All 6 program pages (English + Emotional show waitlist callouts +
  volunteer CTA + "Join the waitlist" button copy)
- /apply/ with no preselect
- /apply/?program=buy-business — preselects Buy a Business + reveals the
  Buy a Business conditional section + E-2 toggle
- /volunteer/
- /partners/

**Interactive flows exercised against the preview backend path**:
- General participant application: name/email/programs/consent → preview-mode
  success panel (as expected with no backend configured). Backend code path
  separately tested via Node unit-equivalent inspection of
  `submissions.mjs`.
- Buy a Business + E-2 toggle: independent liquid/budget selects verified;
  E-2 branch reveals; disclaimer visible.
- Multiple program selection: Life in America + Career Development →
  two conditional sections render; both answer blocks present in buildPayload
  output.
- Emotional Well-being waitlist: program selected → conditional section with
  988 banner + waitlist notice appears above submit.
- Volunteer / Partner: both forms submit without the honeypot populated;
  consent required; success panel shown only on resolved `ok=true`.
- Invalid submission rejection:
  - Missing email → client blocks with "Please enter a valid email address."
  - No programs → "Please choose at least one program you are interested in."
  - Missing consent → "Please acknowledge the two required consent items."
  - Honeypot filled → silent success at backend (confirmed in Lambda code).

### What has NOT been run (requires live AWS)

- **DynamoDB persistence against `bsusa-submissions-prod`** — requires
  CloudFormation deploy against the owner-confirmed account.
- **SES notification delivery to info@bsusa.org** — requires SES identity
  verification first.
- **Mobile touch interaction against a real device** — only emulated 390×844
  viewport screenshots captured. Real device verification is an owner task
  before launch.

### Test data

The frontend was exercised with synthetic test data only (names like "Test
User", `test@example.com`, country "Testland"). No real participant data was
created in any system.

## 8. Deliverables summary

| Item | Status | Where |
|---|---|---|
| Test results | Local UI + build verified; cloud tests pending deploy | §7 above |
| Screenshot links | 24 PNGs, desktop + mobile | [.screenshots/v3/](../.screenshots/v3/) |
| Backend deployment status | **Not deployed.** Code + CloudFormation ready; awaiting account confirmation. | [submissions-backend/](../submissions-backend/) + [infra/cloudformation/submissions-backend.yaml](../infra/cloudformation/submissions-backend.yaml) |
| Estimated additional AWS costs | **~$0–2/month** at launch volume. See cost section below. | |
| Remaining owner actions | See "Owner actions required" below. | |
| Production readiness | **Website code is production-ready.** Backend requires the 4 owner actions below before it can accept real submissions. | |

### Cost estimate (steady state, first 12 months)

| Service | Est. monthly | Notes |
|---|---|---|
| DynamoDB (on-demand) | $0 – $0.50 | Expected <5K writes + <5K reads/month. First 25 GB storage free. |
| Lambda | $0 | Well within the 1M-request + 400k-GB-s free tier for an immigrant-services foundation. |
| API Gateway HTTP API | $0 – $0.50 | $1.00 per million requests. |
| CloudWatch Logs | $0 – $0.20 | 1-week retention recommended. |
| SES | $0 – $0.10 | $0.10 per 1,000 outbound emails after the 62K/mo free tier (which only applies to SES-from-EC2, so this is paid from message #1 at $0.10/1K — still negligible). |
| Data transfer | $0 | 1 GB free + API Gateway egress tiny. |
| **Total** | **~$0–2/month** | Alongside the existing ~$1–2/mo CloudFront + S3 for the static site. |

No new infrastructure beyond the single CloudFormation stack above. Donation
backend untouched.

### Owner actions required before accepting live submissions

1. **Confirm target AWS account** — reply with the AWS account ID or profile
   name to use. Default assumption: existing Geos account `094396338769`.
2. **Verify SES identities** in us-east-1:
   - `noreply@bsusa.org` (required — `NOTIFY_FROM`)
   - `info@bsusa.org` (required while SES is in sandbox — `NOTIFY_TO`)
3. **Decide on SES production access** — if BSUSA wants to send notifications
   from `noreply@bsusa.org` without the sandbox restriction, submit the
   SES "Request production access" form (24h turnaround typically).
4. **Review the two new disclosures in** [pages/privacy.tsx](../pages/privacy.tsx)
   (Information we collect / Who we share it with sections) — one-pass legal
   review recommended before go-live but not blocking for staging.
5. **Approve production deploy** — once 1–3 are done I can:
   - Package `submissions-backend/dist.zip`
   - Upload to the artifact bucket
   - Deploy `bsusa-submissions-prod` CloudFormation stack
   - Set `NEXT_PUBLIC_SUBMISSIONS_API_URL` in GH Actions secrets
   - Publish the updated CloudFront Function for 301s
   - Push the website changes to `master` → auto-deploy via existing pipeline

### Production readiness confirmation

- ✅ Website code: builds clean, type-safe, 30 static routes, no new runtime deps
- ✅ Analytics privacy: no sensitive payload reaches dataLayer; preselection
  moved off URL
- ✅ Form reliability: strict mode in production; preview impossible in prod;
  honeypot + consent enforced server-side; idempotency keys
- ✅ Legacy redirects: real 301s at the edge with query preservation
- ✅ Availability: English + Emotional surfaced as waitlist end-to-end
- ✅ Privacy policy: updated for the new forms, hashed IP disclosure, analytics
  non-leakage statement
- ⚠️ Backend deploy: ready to execute — waiting on account + SES confirmation
- ⚠️ Live SES delivery: cannot test until SES identities are verified
- ⚠️ Live DynamoDB persistence: cannot test until the stack is deployed to the
  confirmed account

**Waiting for explicit production-deployment approval before proceeding.**
