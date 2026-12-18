# Community Opportunities, Partners & Impact — Implementation Plan

> Status: **Approved with amendments on 2026-12-17.** See §13 for the
> amendment summary applied on that date; §1–11 have been updated in place
> to reflect the approved shape. §12 is the active decision register with
> the operator's answers inline.
>
> Fastest-safe-delivery target: the SwimRight Academy opportunity live at
> `/opportunities/adaptive-swimming/` in EN/RU/ES behind the existing
> CloudFront + S3 distribution, with a functional application form wired to
> a dedicated opportunities backend (PR-C) and a working admin UI (PR-D).
> PR-A (public pages only, no form) may land first for reviewability but
> the opportunity is not promoted externally until PR-C is live.

---

## 1. Repository and infrastructure audit

**Frontend stack.** Next.js 14, `output: 'export'`, `trailingSlash: true`.
Static artifact in `out/` synced to S3 and invalidated on CloudFront on push
to `master` via `.github/workflows/deploy.yml`. No server-rendered runtime.

**Hosting.** S3 bucket (REST origin, OAC) behind CloudFront distribution
`E24E5JEHIDPSWQ` with CloudFront Function `bsusa-rewrite-index`
([scripts/cf-rewrite-function.js](../scripts/cf-rewrite-function.js))
rewriting trailing-slash and extension-less URIs to `index.html`, plus a
host-based 301 from `bsusa.org`→`betterstartusa.org` and four legacy program
slug redirects.

**Localization.** Centralized in [lib/i18n/](../lib/i18n/) with dictionaries
in [locales/{en,ru,es}/](../locales/). English lives at `/foo`, RU/ES mirror
at `/ru/foo` + `/es/foo`. Each `pages/{ru,es}/<path>.tsx` is a single-line
re-export of a shared implementation under
[components/pages/](../components/pages/). Translation parity is CI-enforced
by [scripts/validate-translations.mjs](../scripts/validate-translations.mjs)
(runs as `prebuild`). Sitemap + robots.txt are generated at build time by
[scripts/generate-sitemap.mjs](../scripts/generate-sitemap.mjs).

**Backends.** Two independent Lambda stacks already live, both deployed to
the Geos AWS account, BSUSA-tagged, portable to a separate BSUSA account:

- `bsusa-donation-*` (Stripe checkout/webhook/session) — DynamoDB table
  `bsusa-donations-{test,live}`, three Lambdas, HTTP API,
  [stripe-backend.yaml](cloudformation/stripe-backend.yaml).
- `bsusa-submissions-prod` — single Lambda for POST /apply, /volunteer,
  /partner; DynamoDB table `bsusa-submissions-prod`;
  [submissions-backend.yaml](cloudformation/submissions-backend.yaml). This is
  the architectural blueprint for the opportunity-application endpoint —
  honeypot + idempotency-via-ConditionalCheck + sanitize/validate + SES notify
  in [submissions-backend/submissions.mjs](../submissions-backend/submissions.mjs).

**SES.** Domain identity `betterstartusa.org` verified in `us-east-1`,
`SendingEnabled: true`, out of sandbox (50k/day cap, 14/s rate).

**Analytics.** GTM container loaded via `NEXT_PUBLIC_GTM_ID`, wrapper library
in [lib/analytics.ts](../lib/analytics.ts) + pure core in
[lib/analytics-core.mjs](../lib/analytics-core.mjs). Policy enforced in
comments: never put PII, program slugs, or assessment answers in dataLayer.

**Not present.** No Cognito, no admin UI (Supabase was removed in PR #1,
2026-12-02), no existing dynamic routing, no `[slug].tsx` pages yet, no
WAF, no public read-only API.

---

## 2. Proposed technical architecture

Three layers, each independently deployable and independently reversible:

### 2.1 Content layer — baked at build

Opportunity, partner, community-resource, impact-metric and success-story
*content* (localized title, description, images, eligibility text) is baked
into the Next.js static export via `getStaticPaths` + `getStaticProps`. Build
time pulls from either (a) a git-tracked JSON file as a bootstrap or (b) a
`public-read` DynamoDB scan at build time once the admin UI is live. This
preserves real `<meta>` and `<title>` for every opportunity URL so social
sharing (WhatsApp, Telegram, Facebook, Instagram) renders correct OG previews
— those scrapers do **not** execute JavaScript reliably.

Rebuild latency is ~1 minute end-to-end (verify / build / S3 sync / CF
invalidate). Content publishes happen once a week at most.

### 2.2 State layer — live from DynamoDB

The *dynamic* fields on an opportunity — `status`, `remainingAvailability`,
`confirmedPlacements`, `lastAvailabilityUpdate` — are **not** baked. The
opportunity detail page client-side-fetches them from
`GET /public/opportunities/{slug}` at render time and cross-fades a
"loading..." skeleton into the live number. This hits the §4.4 requirement
that "availability updates propagate without a redeployment." The response
is cached at CloudFront for 60 s so a spike in traffic cannot melt the
Lambda.

Draft/Archived opportunities never appear in the public GET response and the
build-time `getStaticPaths` filter excludes them from `out/`, so a leaked
slug returns a 404 before the client-side fetch would even fire.

### 2.3 Workflow layer — applications and admin

Public writes (opportunity application, feedback) hit `POST
/public/...` endpoints that mirror the existing submissions-backend
honeypot/idempotency/CORS/throttle shape.

Admin reads/writes are in a separate HTTP API stage protected by a Lambda
authorizer that verifies Google OIDC ID tokens and checks `email` against an
SSM-stored allowlist — initially a single address. See §4.

### 2.4 Visual summary

```
             ┌────────────────────────────────────────────────┐
             │                CloudFront                      │
             │  E24E5JEHIDPSWQ  +  bsusa-rewrite-index CF Fn  │
             └───────────┬───────────────────────────┬────────┘
                         │ /* static                 │ /public/*, /admin/*
                         ▼                           ▼
                   ┌───────────┐              ┌──────────────┐
                   │    S3     │              │ HTTP API GW  │
                   │  bucket   │              └──┬───────┬───┘
                   └───────────┘                 │       │
                                    ┌────────────┘       └──────────┐
                                    ▼                               ▼
                           ┌──────────────┐               ┌──────────────┐
                           │ Public Lambda│               │ Admin Lambda │
                           │ (read+apply) │               │ (CRUD+status)│
                           └───┬──────┬───┘               └──────┬───────┘
                               │      │                          │
                               ▼      ▼                          ▼
                         DynamoDB   SES         Google OIDC authorizer Lambda
                     (4 tables)  (notify)               │
                                                        ▼
                                                 /bsusa/admin/allowlist (SSM)
```

---

## 3. Static-export dynamic routing solution

**Decision: `getStaticPaths` + `getStaticProps` + client-side availability
hydration.**

Why not the alternatives:

| Option | Why rejected |
|---|---|
| Pure CSR (`/opportunities/?o=<slug>`) | OG preview scrapers do not run JS — the §14 "works when opened from WhatsApp/Telegram/Facebook/Instagram" requirement fails. |
| CloudFront Function URL rewrite to a single `/opportunities/_detail/` | Same OG problem. Also fights the existing CF Function. |
| Lambda@Edge origin-request prerender | Significantly more infra and ops burden, charges per request, no observability gain over a rebuild. |
| Drop `output: 'export'` → Next server runtime | Explicitly prohibited by the spec ("Preserve the existing Next.js static-export architecture"). |

**Chosen: rebuild on publish, live hydration on availability.**

- `pages/opportunities/[slug].tsx` + `pages/{ru,es}/opportunities/[slug].tsx`
  use `getStaticPaths({ fallback: false })` and emit one HTML file per
  (slug × locale).
- Content (title, description, eligibility, i18n) is baked.
- `status`, `remainingAvailability`, `confirmedPlacements`,
  `lastAvailabilityUpdate` are fetched client-side from `GET /public/opportunities/{slug}`.
- "Publish a new opportunity" = admin UI writes to DynamoDB + triggers a
  GitHub Actions `workflow_dispatch` (via `repository_dispatch` from the admin
  Lambda using a scoped PAT or GH App installation token stored in SSM).
  Round-trip ~1 minute.
- "Update availability" = admin UI writes to DynamoDB; no rebuild; frontend
  reflects within one CloudFront-cache TTL (60 s).

**SEO implications.** Every opportunity gets a canonical URL, hreflang
alternates for en/ru/es, full OG/Twitter card tags, and shows in the sitemap.
Draft/Archived opportunities are omitted from the build (so they also don't
appear in the sitemap).

**Limitations to document.**

- Availability number is briefly empty on first render (spinner) — should
  render as "Checking availability…" not "0 remaining".
- Admin-triggered rebuilds take ~1 minute; the admin UI shows a "publishing"
  state during that window and polls the GitHub Actions run status.
- GitHub Actions concurrency: the deploy workflow needs `concurrency: group:
  deploy, cancel-in-progress: false` to serialize publishes.
- Rollback: a bad publish is `git revert` + push, same as today.

---

## 4. Administrative authentication recommendation

**Approved: Google OIDC via the BSUSA Google Workspace + Lambda authorizer +
SSM-stored email allowlist.** Per the 2026-12-17 amendments, administrative
access is **bound to a dedicated `@betterstartusa.org` Workspace account**,
not to a personal Gmail address. The SSM allowlist defaults to empty; the
authorizer refuses all admin calls until operator populates it.

### Token verification — use the official library

The authorizer Lambda imports `google-auth-library` (official Google Node
SDK) and calls
`new OAuth2Client(clientId).verifyIdToken({ idToken, audience: clientId })`.
That method performs:

- JWKS fetch + signature verification (library caches keys).
- `iss` ∈ {`https://accounts.google.com`, `accounts.google.com`}.
- `aud` == client ID.
- `exp` / `nbf` enforcement.

In addition, the authorizer explicitly checks `payload.email_verified ===
true` and `payload.hd === 'betterstartusa.org'` once the Workspace domain is
active (a cheap extra barrier against non-Workspace Google accounts). The
`hd` check falls back to allowlist-only if the Workspace migration isn't
complete.

No hand-rolled JWT parsing. The only reason we'd ever touch the raw token
is to log the `email` claim to audit after verification succeeds.

### Browser lifecycle — verified against the official SDK

Google Identity Services (GIS) issues 1-hour ID tokens via `google.accounts.id`.
There is **no documented silent renewal** method on GIS for ID tokens —
`google.accounts.id.renew()` is not part of the official API. The supported
patterns for continued sessions are:

1. **GIS One Tap re-prompt**: call `google.accounts.id.prompt()` a few
   minutes before expiry. If the user is still signed in to Google in the
   browser, it completes silently; otherwise it opens the consent dialog.
2. **OAuth 2.0 Authorization Code flow with backend session cookie**:
   out of scope for this static SPA (would require a session-management
   backend).

**Our choice**: pattern 1. The admin SPA tracks `exp` from the decoded
(unverified) token locally, warns the user at `exp - 5min`, and retries the
GIS prompt. If the retry doesn't succeed in 30 seconds, the UI blocks and
forces a manual sign-in. Admin sessions are inherently low-frequency so
even without any renewal the UX cost is acceptable — operator re-signs-in
hourly.

Token stored **in memory only** (never `localStorage` / `sessionStorage` /
cookie). A page refresh re-triggers the GIS prompt, which succeeds silently
in the common case.

### Admin audit

Every authorized call writes a record to `bsusa-admin-audit-prod`:
actor-email-hash, action, resourceType, resourceId, IP hash, outcome, ts.
Separate table so `GetItem`/`Query` on business data never scans past audit
rows. TTL 90 days (admin-configurable later).

### Operator setup — exact steps

1. In Google Cloud Console (logged into the BSUSA Workspace org):
   `APIs & Services → OAuth consent screen` — set user type to **Internal**
   (restricts sign-in to the Workspace domain). App name:
   "Better Start USA Admin". Scopes: `openid`, `email`, `profile`. No
   restricted scopes.
2. `APIs & Services → Credentials → Create Credentials → OAuth 2.0 Client ID`:
   - Application type: **Web application**
   - Name: `bsusa-admin-prod`
   - Authorized JavaScript origins: `https://www.betterstartusa.org`
   - Authorized redirect URIs: (none — we use GIS, not server redirect)
   - Save. Copy the Client ID.
3. Store the Client ID in SSM:
   ```
   aws ssm put-parameter --name /bsusa/admin/google_client_id \
     --type SecureString --tier Standard \
     --value "<client_id>.apps.googleusercontent.com"
   ```
4. Populate the admin allowlist (required — authorizer refuses all requests
   while this is empty or absent):
   ```
   aws ssm put-parameter --name /bsusa/admin/allowlist \
     --type SecureString --tier Standard \
     --value '["president@betterstartusa.org"]'
   ```
5. Add to GH Actions secrets:
   `NEXT_PUBLIC_GOOGLE_CLIENT_ID=<client_id>.apps.googleusercontent.com`.

Nothing else is needed for the browser flow — no client secret.

---

## 5. Proposed DynamoDB data model

**Four separate tables.** Choice rationale: heterogeneous access patterns +
heterogeneous IAM scopes (admin-write vs. public-read, PII vs. public
content). Single-table design doesn't pay off at this scale.

### 5.1 `bsusa-opportunities-prod`

One partition key, `pk`, with structured sort key `sk` to co-locate
per-opportunity records.

| pk | sk | Purpose |
|---|---|---|
| `OPP#<slug>` | `META` | Shared fields: status, counts, dates, categoryId, partnerId, servicedCounties[], languages[], capacityType, min/max, confirmed, applicationFormId, featuredImage, publishedAt, updatedAt, internalNotes |
| `OPP#<slug>` | `I18N#en` | Localized title, summary, detailedDescription, eligibility, applicationInstructions |
| `OPP#<slug>` | `I18N#ru` | (same, ru) |
| `OPP#<slug>` | `I18N#es` | (same, es) |
| `OPP#<slug>` | `FORM` | Field schema (array of `{id, type, required, i18nLabelKey, options?, conditional?}`) |

GSI `status-updatedAt`: pk=`status`, sk=`updatedAt` — for admin filters
("show all Draft opportunities"). Sparse: only `META` items project it.

Capacity invariants are enforced via **DynamoDB `TransactWriteItems`** so
that application status and opportunity capacity move atomically. Placement
confirm:

```
TransactWriteItems([
  { Update:
      TableName: bsusa-opp-applications-prod
      Key: { pk: "APP#<id>" }
      UpdateExpression: "SET currentStatus = :newStatus,
                             statusHistory = list_append(statusHistory, :entry),
                             placementConfirmedAt = :ts"
      ConditionExpression: "currentStatus <> :newStatus AND
                            attribute_not_exists(placementConfirmedAt)" },
  { Update:
      TableName: bsusa-opportunities-prod
      Key: { pk: "OPP#<slug>", sk: "META" }
      UpdateExpression: "ADD confirmedPlacements :one
                         SET lastAvailabilityUpdate = :ts"
      ConditionExpression: "confirmedPlacements < maxCapacity" },
])
```

Either both writes commit or neither does. This blocks: negative counts,
accidental double-confirmations, status-updated-but-capacity-not, and
capacity-updated-but-status-not — all of which were failure modes of the
single-item conditional approach I proposed in the original plan.

Cancellation mirrors the shape with `ADD confirmedPlacements :negOne` and a
`ConditionExpression: "confirmedPlacements > :zero"` guard. Status history
is appended in the same transaction.

**Single source of truth.** Operational opportunity data (status, capacity
counters, dates, authorized placements) lives in `OPP#<slug> / META` only.
Localized content lives in the `I18N#<loc>` items. A built artifact in S3
reflecting old availability is accepted — frontend re-reads `META` on page
load (§2.2) so the bake is never authoritative for state.

### 5.2 `bsusa-opp-applications-prod`

| Attribute | Type | Notes |
|---|---|---|
| `pk` | S | `APP#<idempotencyKey>` (client-generated UUID, same pattern as existing submissions) |
| `opportunitySlug` | S | FK → opportunities table (GSI partition key) |
| `createdAt` | S | ISO8601 (GSI sort key) |
| `currentStatus` | S | One of the 11 workflow statuses from §5.2 of spec |
| `statusHistory` | L | `[{status, at, byAdminHash, note}]` append-only list |
| `applicant` | M | `{firstName, lastName, email, phone, preferredLanguage, county, zip, ...}` (encrypted at-rest by DDB default KMS) |
| `opportunityAnswers` | M | Opportunity-specific fields from `FORM` schema |
| `consents` | M | `{privacy: bool, contactByFoundation: bool, shareWithProvider: bool, at}` |
| `ipHash`, `userAgent`, `locale` | S | audit metadata |
| `internalNotes` | L | `[{at, byAdminHash, note}]` admin-only |

GSI `opportunity-createdAt`: pk=`opportunitySlug`, sk=`createdAt` — for the
admin "list applications for opportunity X, newest first" query.

GSI `status-createdAt`: pk=`currentStatus`, sk=`createdAt` — for "show all
Submitted applications across opportunities".

Point-in-time recovery: **on**.

### 5.3 `bsusa-partners-prod`

| pk | sk | Purpose |
|---|---|---|
| `PARTNER#<id>` | `META` | organizationType, serviceCategories, geographicCoverage, languages, relatedOpportunitySlugs, partnershipStatus (`partner` or `community_resource`), displayOrder, published, website, logoKey |
| `PARTNER#<id>` | `I18N#<loc>` | Localized name (if different), description |

Stories and metrics live in a sibling table pair for Phase 2:

- `bsusa-impact-prod` — pk: `STORY#<slug>` or `METRIC#<key>`, sk: `META` or
  `I18N#<loc>`. Status: `draft | pending | published | archived`.

### 5.4 `bsusa-feedback-prod`

| pk | Attributes |
|---|---|
| `FB#<id>` | name, email, applicationRef?, category, rating (1-5), message, suggestions, publishConsent: bool, attribution: `anonymous | first_name | full_name`, status: `pending | approved | rejected | archived`, approvedBy, approvedAt, approvedText (reviewed by admin — never auto-publish raw text), createdAt |

### 5.5 `bsusa-admin-audit-prod`

TTL enabled, 90-day retention. pk: `AUDIT#<yyyy-mm-dd>`, sk: `<ts>#<uuid>`,
attrs: actorEmailHash, action, resourceType, resourceId, ipHash, outcome.

---

## 6. API endpoint inventory

Base: `https://<api-id>.execute-api.us-east-1.amazonaws.com` (new HTTP API
stack separate from donations + submissions, to keep IAM/CORS/throttle
boundaries clean).

### Public — no auth, pinned CORS to `https://www.betterstartusa.org`

```
GET  /public/opportunities                     → list of published (status != draft|archived)
GET  /public/opportunities/{slug}              → live state for one opportunity (status, counts)
POST /public/opportunities/{slug}/apply        → submit an application (idempotent, honeypot)
GET  /public/partners                          → list of published partners
GET  /public/community-resources               → list of community resources
GET  /public/stories                           → list of published success stories
GET  /public/stories/{slug}                    → one story
GET  /public/metrics                           → verified metrics only
GET  /public/feedback                          → approved feedback only
POST /public/feedback                          → submit feedback (never auto-published)
```

### Admin — Bearer <Google-OIDC-ID-token>, allowlist-gated

```
# Opportunities
GET    /admin/opportunities
GET    /admin/opportunities/{slug}
POST   /admin/opportunities                    → create (+ triggers publish workflow on first publish)
PATCH  /admin/opportunities/{slug}             → edit shared or i18n fields
POST   /admin/opportunities/{slug}/publish     → status→open|limited|waitlist (+ CI rebuild)
POST   /admin/opportunities/{slug}/unpublish
POST   /admin/opportunities/{slug}/archive

# Applications
GET    /admin/applications?opportunity=&status=
GET    /admin/applications/{id}
PATCH  /admin/applications/{id}/status
POST   /admin/applications/{id}/placements/confirm
POST   /admin/applications/{id}/placements/cancel
POST   /admin/applications/{id}/notes

# Partners / resources / stories / metrics
GET    /admin/partners  +  CRUD
GET    /admin/stories   +  CRUD + publish
GET    /admin/metrics   +  CRUD
GET    /admin/feedback  +  PATCH (approve | reject | archive | publish)

# Audit
GET    /admin/audit?from=&to=
```

Throttles: 10 req/s steady, burst 20 (matching existing submissions stack).

---

## 7. Existing components and services to reuse

| Need | Reuse | Where |
|---|---|---|
| Locale resolution + hreflang + canonical | `lib/i18n`, `SeoHead` | as-is |
| Shared-impl + locale re-export pattern | `components/pages/`, `pages/{ru,es}/` | add new mirrors |
| Page hero + section shell styling | `PageHero`, `.container-page`, `btn-primary`, `card` classes | as-is |
| Honeypot + idempotency + CORS + SES notify scaffolding for Lambda | `submissions-backend/submissions.mjs` | fork as `opp-apply.mjs` |
| Lambda packaging + deploy script pattern | `scripts/deploy-stripe-test.sh` | fork as `deploy-opps-prod.sh` |
| CloudFormation pattern for DDB + Lambda + HTTP API + CORS + throttle | `cloudformation/submissions-backend.yaml` | fork as `opportunities-backend.yaml` |
| Submissions client with preview-mode fallback | `lib/submissions.ts` | fork as `lib/opportunities-client.ts` |
| CI translation parity | `scripts/validate-translations.mjs` | as-is (will auto-detect new keys) |
| Sitemap generator | `scripts/generate-sitemap.mjs` | extend with opportunity + partner + story paths |
| CloudFront Function URL handling | `scripts/cf-rewrite-function.js` | as-is |
| SES sender identity | `betterstartusa.org` SES domain | as-is |
| GTM analytics wrapper | `lib/analytics.ts` | add `opportunity_*` events |
| GH Actions deploy + concurrency | `.github/workflows/deploy.yml` | add `concurrency` + `repository_dispatch` trigger |
| Nav/footer structure | `Header.tsx`, `Footer.tsx` | add "Opportunities" link + Phase 2 additions |

---

## 8. Required infrastructure changes

- **New CFN stack `bsusa-opportunities-prod`** —
  [cloudformation/opportunities-backend.yaml] (to be added)
  - 4 DynamoDB tables (opportunities, applications, partners, feedback) with
    GSIs and PITR. The impact table can be deferred to Phase 2.
  - 2 Lambdas: `bsusa-opp-public` (read + application submit),
    `bsusa-opp-admin` (CRUD + status ops).
  - 1 authorizer Lambda: `bsusa-admin-authorizer`.
  - HTTP API with two stages (public + admin) or two routes with different
    auth. Separate stages are cleaner for throttling.
  - SES send permissions (already covered by existing policy pattern).
  - SSM SecureString parameters:
    `/bsusa/admin/google_client_id`,
    `/bsusa/admin/allowlist`,
    `/bsusa/admin/gh_dispatch_token` (fine-grained PAT or GH App token for
    rebuild triggers),
    `/bsusa/submissions/ip_hash_salt` (reuse existing or new).
  - IAM roles scoped per Lambda, no `arn:aws:*:*` wildcards.
- **Extend `.github/workflows/deploy.yml`** —
  - Add `repository_dispatch` trigger type `publish-opportunity`.
  - Add `concurrency` block.
  - Add new `NEXT_PUBLIC_OPPORTUNITIES_API_URL` + `NEXT_PUBLIC_GOOGLE_CLIENT_ID`
    env vars sourced from GH secrets.
- **CloudFront** — no distribution change needed. Existing CF Function
  already handles trailing-slash rewriting correctly for `/opportunities/<slug>/`.
  Confirm cache behavior for `/public/*` and `/admin/*` is **bypass cache**
  (TTL 0) — or add explicit "no-cache" headers from API Gateway.
- **CORS** — add `https://www.betterstartusa.org` (and keep legacy
  `https://www.bsusa.org` until canonicalization lockdown, same policy as
  donations backend).

### 8.1 Unpublish / archive must evict CDN + S3

Per the 2026-12-17 amendment: when an admin unpublishes or archives an
opportunity, the public API drops it immediately AND the admin API triggers
a GH Actions rebuild that re-runs `aws s3 sync --delete` (which prunes the
now-absent `/opportunities/<slug>/index.html` from S3) **followed by** a
CloudFront invalidation scoped to `/opportunities/<slug>/*` (not `/*` — we
don't want to blow the entire cache).

Belt-and-braces, the admin Lambda also issues a direct `s3 delete-object`
for the unpublished slug's `index.html` keys (en + ru + es) BEFORE firing
the rebuild, so that even if the rebuild is delayed the public URL already
returns 404 at the origin. CloudFront caches the 404 for the invalidated
path.

### 8.2 Notification pattern (§5 amendment)

Internal notification emails sent on application submission:

- Subject: `"New opportunity application — <opportunity slug> — ref <id>"`
- Body:
  ```
  A new application was submitted for "<opportunity slug>".
  Reference: <idempotencyKey>
  Review in the admin interface:
  https://www.betterstartusa.org/admin/applications/<idempotencyKey>

  This email intentionally contains no applicant or opportunity payload.
  ```
- Recipient: resolved at Lambda cold-start from SSM parameter
  `/bsusa/opp/notify_to` (JSON array of addresses). Default:
  `["info@betterstartusa.org"]`. Operator can add/remove recipients without
  a redeploy by updating the SSM parameter and bouncing the Lambda
  (publish a new version by updating description — CFN-safe).
- From: `"Better Start USA <noreply@betterstartusa.org>"` via the existing
  verified SES identity.

Per the amendment: **personal email accounts never receive a copy** of
applications. The president accesses applications only through the
admin UI, which requires Workspace sign-in.

---

## 9. Estimated monthly AWS operating cost

At expected launch scale (≈1–2 opportunities, SwimRight only, ~100
opportunity-page views/day, ~5 applications/week):

| Resource | Est. cost (USD/mo) |
|---|---|
| DynamoDB on-demand (4 tables, < 1M reads + < 10k writes) | < $0.50 |
| Lambda invocations (public reads ~3k/day, admin a few dozen/day, authorizer same) | < $0.30 |
| API Gateway HTTP (public + admin, < 100k req total) | < $0.10 |
| SES (transactional emails, < 1k/mo) | $0.00 (free tier) |
| CloudWatch Logs (1-month retention) | < $0.10 |
| CloudFront (included — same distribution) | $0.00 |
| **Total new monthly** | **≈ $1.00** |

Scales linearly. At 10× traffic: still < $10/mo. Fits comfortably under the
existing $20/mo budget alarm in [budgets.yaml](cloudformation/budgets.yaml).

---

## 10. Privacy and security considerations

Addressed by design, mapped to §12 of the spec:

- **Data minimization.** SwimRight application does not request SSN,
  immigration documents, medical documentation, or child DOB (we store
  integer age bucket only). No PII in analytics (existing policy).
- **Encryption.** DynamoDB default encryption at rest (AWS-managed KMS);
  TLS everywhere in transit.
- **Admin access.** Lambda authorizer with SSM-stored allowlist; initial
  roster = 1. Audit log table captures every admin call.
- **Partner-sharing consent.** Explicit `shareWithProvider` boolean,
  separate from the privacy-policy consent. The Lambda refuses to include
  applicant PII in any outbound notification to a provider until an admin
  manually fires the `/admin/applications/{id}/refer` endpoint (with the
  consent verified server-side).
- **Public-publication consent.** Feedback and story publication require
  explicit server-verified `publishConsent` = true AND admin approval. The
  public endpoint only returns `status = approved` records.
- **Retention.** Admin audit TTL 90 days. Applications retained until
  admin-initiated deletion endpoint runs (anonymizes PII in place, retains
  non-PII fields for metrics).
- **Input validation + size caps + idempotency.** Mirrors existing
  submissions backend.
- **Rate limit.** API Gateway stage throttling 10 req/s steady, 20 burst.
- **Honeypot.** `hp` field hidden on every form.
- **Safe logging.** Lambda logs never serialize `payload` fields. Errors
  log only error name + message slice.
- **Public API scope.** Public endpoints never return `internalNotes`,
  `statusHistory`, or Draft/Archived content. Server-side filter, not
  client-side.

Privacy policy at [pages/privacy.tsx](../pages/privacy.tsx) needs a
one-paragraph addition disclosing the new DynamoDB tables and the
provider-referral consent. To be done in PR-A alongside the new routes.

---

## 11. Implementation sequence and PR breakdown

Phase 1 ships as **four mandatory PRs**, each on its own feature branch,
reviewed and merged in order. The opportunity is **not promoted externally
until PR-C lands**, per the 2026-12-17 amendment.

### PR-A — public opportunity pages (no application form yet)

Feature branch: `feat/opportunities-pr-a-public-pages`.

Goal: ship the public opportunity pages, nav, i18n and social-sharing
scaffolding. The pages are reviewable and can merge to `master` (auto-deploys
per existing CI) but the detail page shows **no application form** — instead
it displays an informational "Applications opening soon" panel with the
provider details and a plain `mailto:info@betterstartusa.org` contact link
(NOT a form). Explicitly disallowed by the amendment: temporary mailto
forms, preview-mode simulated-success panels, any UI that looks like a
working submission.

- `lib/opportunities.ts` — shape types + initial SwimRight entry. Status
  `coming_soon` until PR-C flips it.
- `pages/opportunities/index.tsx` + `pages/opportunities/[slug].tsx` with
  `getStaticPaths({ fallback: false })`.
- `pages/{ru,es}/opportunities/*` thin re-exports.
- `components/pages/OpportunitiesIndexPage.tsx`,
  `OpportunityDetailPage.tsx`.
- `locales/{en,ru,es}/opportunities.json` + new keys in `common.json` (nav)
  and `pages.json` (shared page text).
- Update `Header.tsx` nav + `Footer.tsx` get-involved column.
- Update `scripts/generate-sitemap.mjs`: include opportunity index + SwimRight
  slug path in all three locales.
- Extend `components/SeoHead.tsx` with Open Graph + Twitter Card support
  (title, description, image, type=article).
- Add analytics event `opportunity_viewed` (slug and locale as generic
  non-sensitive dimensions).
- Privacy policy addendum in `pages/privacy.tsx` disclosing the forthcoming
  opportunities DynamoDB tables + provider-referral consent (so the policy
  is ready by the time PR-C enables submissions).

Risk: very low. Zero new infra. Reverting = `git revert`.

### PR-B — opportunities backend infra

Feature branch: `feat/opportunities-pr-b-backend`.

- `infra/cloudformation/opportunities-backend.yaml`:
  - 4 DynamoDB tables (opportunities, opp-applications, partners, feedback)
    with GSIs, PITR, `TimeToLive` on audit later.
  - 2 Lambdas (`bsusa-opp-public`, placeholder for admin), authorizer
    stubbed for now.
  - HTTP API with `/public/*` routes, CORS, throttle 10 req/s + burst 20.
  - IAM scoped per Lambda.
  - SSM parameters: `/bsusa/opp/notify_to`, `/bsusa/opp/ip_hash_salt`.
- `opportunities-backend/` directory mirroring `submissions-backend/`:
  `opp-public.mjs` (read + application POST), `test/*.mjs` unit tests
  (same pattern — node:test).
- `scripts/deploy-opportunities-prod.sh` modeled on
  `scripts/deploy-stripe-test.sh` with the account-ID guard.
- Seed script `scripts/seed-swimright.mjs` that writes the SwimRight META +
  I18N items via a DDB `TransactWriteItems`.

Deliverable: API endpoints live, SwimRight seeded. Frontend doesn't call them
yet. Operator smokes `curl` the endpoints.

### PR-C — functional application + live availability

Feature branch: `feat/opportunities-pr-c-wire-up`.

- `lib/opportunities-client.ts` — fetch helpers for
  `GET /public/opportunities/{slug}` and
  `POST /public/opportunities/{slug}/apply`, modeled on
  `lib/submissions.ts` (honeypot, idempotency key, preview-mode fallback
  only in dev).
- `components/pages/OpportunityDetailPage.tsx` — hydrate live availability
  on mount, render status badge, enable the application form only when the
  API confirms `status ∈ {open, limited, waitlist}`. If the hydration fetch
  fails, the form is disabled and the UI shows "Checking availability…
  (retry)" (per amendment §10: "If live availability cannot be verified,
  disable application submission until the backend becomes available").
- New `components/OpportunityApplicationForm.tsx` — opportunity-specific
  form (SwimRight fields from spec §6: parent info, county/ZIP, child age,
  swimming experience, preferred schedule, optional accessibility notes,
  consents).
- SES notification wiring per §8.2 (reference + admin link, no payload).
- Analytics events `opportunity_application_started`,
  `opportunity_application_submitted` with no sensitive dimensions.
- Flip SwimRight status in DDB from `coming_soon` to `open` via the seed
  script or a small admin-CLI helper (temporary — PR-D supersedes this).
- Add `NEXT_PUBLIC_OPPORTUNITIES_API_URL` to GH secrets.

Deliverable: real application submissions end-to-end. **Opportunity may now
be promoted externally.**

### PR-D — admin UI (MANDATORY for Phase 1)

Feature branch: `feat/opportunities-pr-d-admin`.

Per the 2026-12-17 amendment, admin UI is required for Phase-1 completion.
No CLI-only bridge. The president must manage opportunities and applications
without developer assistance.

- `infra/cloudformation/opportunities-backend.yaml` extension: admin HTTP
  API routes under `/admin/*`, `bsusa-admin-authorizer` Lambda using
  `google-auth-library` for ID-token verification (§4), `bsusa-opp-admin`
  Lambda for CRUD + status ops.
- `bsusa-admin-audit-prod` DynamoDB table with TTL.
- Reusable admin shell at `/admin`:
  - Google OIDC sign-in via GIS (One Tap), using the lifecycle pattern
    from §4 (no renew() assumption, re-prompt near expiry).
  - Nav: Opportunities / Applications / Audit (Phase 2 adds Partners,
    Feedback, Stories, Metrics into the same shell).
- Opportunities module:
  - List + filter by status.
  - Create / edit metadata + per-locale content.
  - Publish / unpublish / archive. Unpublish/archive invalidates
    `/opportunities/<slug>/*` on CloudFront and deletes the S3 key(s);
    see §8.1. UI shows `publishing | published | publication_failed` with a
    retry button.
  - Availability + capacity updates (no rebuild; writes to META).
- Applications module:
  - List + filter by opportunity + status.
  - Detail view with full applicant info (only visible after Google sign-in).
  - Status transitions (the 11 states from spec §5.2).
  - Referral action — marks "Referred to partner" + optionally sends the
    applicant's info to a configured provider email (with `shareWithProvider`
    consent server-checked).
  - Placement confirm / cancel via `TransactWriteItems` (§5.1).
  - Internal notes.
- Audit module: paginated list of admin audit records.

Deliverable: Phase 1 complete. President operates independently.

### Phase-2 PRs (not in initial scope; ordered per amendment §12)

- PR-E: Partners + Community Resources directory (Partners first, per
  amendment).
- PR-F: Beneficiary feedback + success stories.
- PR-G: Verified impact metrics + homepage integration.

Each independently deployable.

### Not touched by any Phase-1 PR

Per amendment §13 — donation flow, Stripe stack, Florida Charitable
Solicitation Disclosure, and FDACS registration status remain unchanged.
Any compliance change identified during implementation gets a separate
operator flag.

---

## 12. Decision register (approved 2026-12-17)

| # | Decision | Status |
|---|---|---|
| 1 | Rebuild-on-publish for new opportunities is acceptable. Availability updates do not rebuild. | ✅ Approved |
| 2 | Admin auth: Google OIDC via dedicated `@betterstartusa.org` Workspace account. Personal Gmail not permanently bound. Use `google-auth-library` (not hand-rolled JWT). Verify GIS lifecycle against official SDK (no `renew()` assumption — use prompt re-call near expiry). | ✅ Approved |
| 3 | SwimRight content approved verbatim (provider, location, website, funder, language support, capacity, trial lesson, window through Jan 2027, lesson cadence, individual assessment + acceptance). Communicate that BSUSA facilitates access; SwimRight delivers. Do not imply guaranteed acceptance. | ✅ Approved |
| 4 | No county-specific eligibility restrictions. Collect county + ZIP for referral coordination only. | ✅ Approved |
| 5 | Notification recipient configurable via SSM `/bsusa/opp/notify_to`, default `info@betterstartusa.org`. Notifications contain reference + admin link, no payload. Personal email never receives beneficiary PII. | ✅ Approved |
| 6 | Draft/Archived excluded from static build, public APIs, and sitemaps. Direct URLs 404. Closed/Expired remain accessible but disable application submission and show status clearly. Unpublish evicts S3 + invalidates CloudFront for the slug. | ✅ Approved |
| 7 | No mailto bridge or simulated-success panel in production. PR-A ships with informational-only detail pages (status `coming_soon`). PR-B + PR-C precede public promotion. | ✅ Approved (amendment) |
| 8 | PR-D admin UI is **mandatory** for Phase 1 — not optional. Must support the full opportunity + application lifecycle (CRUD, i18n, publish/unpublish, availability, review, status, referral, placement confirm/cancel, notes). Reusable shell for Phase 2 content types. | ✅ Approved (amendment) |
| 9 | Data consistency: all placement/capacity ops use `TransactWriteItems`. Single source of truth for operational data (`OPP#<slug>/META`). | ✅ Approved (amendment) |
| 10 | Privacy: no slugs, disability info, application answers, or beneficiary IDs in analytics/GTM/Ads. Generic interaction events only. If live availability cannot be verified, application submission disabled. | ✅ Approved (amendment) |
| 11 | Sequence: PR-A (public pages) → PR-B (backend) → PR-C (wire-up) → PR-D (admin) → PR-E (Partners + Community Resources) → PR-F (Feedback + Stories) → PR-G (Impact + homepage). | ✅ Approved (amendment) |
| 12 | Partners + Community Resources implemented before Impact. Confirmed collaborators vs. informational resources kept distinct. SwimRight = initial collaborating service provider. No third-party logos without authorization. No beneficiary testimonials without publication consent. | ✅ Approved |
| 13 | FDACS compliance separate from this task. No changes to donation flow, Stripe, solicitation disclosures. Any compliance change flagged separately. | ✅ Approved |
| 14 | Feature branches + separate PRs. Existing CI/CD unchanged. Verify donation + /apply + /volunteer + /partner workflows remain functional after each PR. | ✅ Approved |

### Remaining operational items — do not block PR-A

- **A1 — Dedicated Workspace admin email.** I don't know the president's
  `@betterstartusa.org` Workspace account name. **The SSM allowlist
  `/bsusa/admin/allowlist` ships empty and the authorizer refuses all admin
  calls until operator populates it.** Operator action required before PR-D
  activation: one `aws ssm put-parameter` call. If a Workspace admin account
  doesn't exist yet, provisioning it is a prerequisite for PR-D cutover and
  I'll flag the dependency at PR-D's review. Non-blocking for PR-A, PR-B,
  PR-C.

- **A2 — OAuth 2.0 Client ID.** Created by operator in Google Cloud Console
  per §4 "Operator setup" steps. SSM parameter + GH Actions secret must be
  populated before PR-D deploy.

- **A3 — SwimRight provider email for future referral.** Not needed for
  Phase-1 submission flow. Needed at PR-D referral-action phase. Operator
  provides when PR-D lands.

- **A4 — Dedicated BSUSA Stripe account** mentioned in Obsidian 2026-12-03
  notes is **out of scope** here; this task does not touch donations
  (amendment §13). §8–10 can be answered later.

---

---

## 13. Amendment summary (2026-12-17)

Approval delivered with amendments on 2026-12-17. Changes applied to this
plan in-place:

- **§4 Authentication** — switched from the original "possibly personal
  Gmail" fallback to a dedicated `@betterstartusa.org` Workspace account
  with Internal OAuth consent (domain-restricted). Mandated use of
  `google-auth-library` for verification. Removed the unsupported `renew()`
  assumption and documented the actual GIS lifecycle (re-prompt near
  expiry).
- **§5 Data model** — upgraded placement/cancel operations from
  conditional single-item updates to `TransactWriteItems` so application
  status and opportunity capacity move atomically. Added history-list
  append inside the same transaction.
- **§8 Infrastructure** — added §8.1 (unpublish/archive evicts both S3 and
  CloudFront caches, with scoped invalidation) and §8.2 (notifications
  contain reference + admin link, zero payload, recipient configurable via
  SSM).
- **§11 Sequence** — PR-A no longer ships a working application form or
  mailto bridge; it ships informational-only pages with `coming_soon`
  status. PR-D (admin UI) promoted from optional to mandatory for Phase 1
  completion. Explicit note that opportunity is not promoted externally
  until PR-C lands.
- **§12 Decisions** — rewritten as an approved decision register rather
  than an open-questions list. Added four remaining operational items (A1–A4)
  that do not block PR-A.
- Donation / Stripe / FDACS / solicitation-disclosure scope: explicitly
  frozen (amendment §13).

**Beginning implementation with PR-A on `feat/opportunities-pr-a-public-pages`.**
