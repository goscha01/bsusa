# GTM container migration — operator checklist

Migration from the personal-account container `GTM-KRPBP963` to a new
container administered under the BSUSA Google Workspace. Preserves the
existing GA4 property (`G-16MNJQJTSE`) and Google Ads link — only the
container swaps.

**Audit result of the current container**: it has zero published event
tags for our dataLayer events. That means **the migration also fixes a
pre-existing gap** — right now `donation_completed` is pushed to the
dataLayer but reaches nothing. After this migration + the GA4 event tag
setup below, it will actually reach GA4 and be importable as a Google
Ads conversion.

## Phase 0 — prerequisites

- [ ] BSUSA Google Workspace admin account available (`donations@betterstartusa.org` or a dedicated `analytics@betterstartusa.org` — pick one with real admin rights, not an alias).
- [ ] Access to https://tagmanager.google.com/ with that account.
- [ ] Access to https://analytics.google.com/ for property `G-16MNJQJTSE` with Admin or Editor. If you don't — skip to Phase 7 before anything else; you need this for the GA4 property to accept imported configuration.
- [ ] Google Ads account for BSUSA accessible with manager-role.

## Phase 1 — create the new container

1. Sign in to https://tagmanager.google.com/ with the BSUSA Workspace admin account.
2. **Admin → Create Account**.
   - Account name: `Better Start USA Foundation`
   - Country: United States
   - Container name: `betterstartusa.org`
   - Target platform: **Web**
3. Accept the Terms of Service. Note the new container ID — it will be `GTM-XXXXXX` (6 chars). **Do not add it to the website yet.**
4. **Admin → User Management** (both Account and Container level):
   - Add your personal Google account as **Admin** (continuity + fallback).
   - Add the BSUSA Workspace admin as **Admin**.
   - Do NOT share the container publicly.

## Phase 2 — import the baseline configuration

1. Download [`gtm-container-export.json`](./gtm-container-export.json) from this repo.
2. In the new container: **Admin → Import Container**.
3. Choose file → select `gtm-container-export.json`.
4. Workspace: **Default Workspace**.
5. Choice: **Merge** (not Overwrite — merge is safer; the container is empty so there's nothing to conflict).
6. Click **Confirm**. GTM will show a preview of what's being imported — expect roughly:
   - 1 GA4 Configuration tag
   - 9 GA4 Event tags (one per approved dataLayer event)
   - 9 Custom Event triggers (exact match)
   - 10 Data Layer Variables
7. If the import reports any errors, see the "Manual fallback" section at the bottom of this doc — each tag/trigger/variable can be recreated by hand in a few minutes.

## Phase 3 — configure the GA4 Configuration tag

The imported baseline uses placeholder `G-16MNJQJTSE`. Verify:

1. **Tags → GA4 - Config**.
2. **Measurement ID**: confirm it is `G-16MNJQJTSE`.
3. **Send a page view event when this configuration loads**: **ON**.
4. **Configuration settings variable**: leave blank (we override per-event).
5. **Triggering**: `All Pages - Page View` (built-in).
6. Save.

## Phase 4 — validate test events in GTM Preview

1. In the new container: **Preview**.
2. Enter `https://www.betterstartusa.org/` → **Connect**.
3. Tag Assistant should open in a new tab with the site. Navigate to `/donate` and submit a **test-mode** donation using Stripe test card `4242 4242 4242 4242`.
4. Back in Tag Assistant → Summary panel.
   - **page_view** should fire exactly once per page navigation (GA4 - Config tag).
   - **donation_checkout_initiated_test** should fire when you click Give — event name has `_test` suffix because production is currently in LIVE mode but the test card is being used… actually wait.

   Correction: the `_test` suffix comes from the **frontend build having pk_test_**, not from the Stripe card used. Production is currently built with `pk_live_`, so events fire WITHOUT the `_test` suffix even when you use a test card — which Stripe will reject in live mode. You can't validate test-mode events against production.

   For validation, choose one of:
   - **A** — spin up `npm run dev` locally with `NEXT_PUBLIC_GTM_ID=GTM-XXXXXX` and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...` set. Then Preview against `http://localhost:3000`.
   - **B** — publish the GTM container to production with the test-mode exclusion already in place (the suffixed event names), then make a real $1 donation from BSUSA's own card. Refund it afterwards.

   A is safer.
5. In Preview, confirm the following events fire with the expected payload (sanity check against `lib/analytics.ts`):
   - `donation_checkout_initiated` → `value`, `currency`, `donor_type`, `frequency` populated.
   - `donation_completed` → `transaction_id` starts with `cs_test_` (in dev) or `cs_live_` (in prod), `value` matches amount, `currency` = `USD`.
   - If org donation: `organization_donation_completed` fires in addition.
   - If monthly: `donation_subscription_started` fires in addition.

## Phase 5 — verify GA4 ingestion

1. Keep Preview open.
2. In GA4: **Admin → DebugView**.
3. Repeat a test event flow. Events should appear in DebugView within ~5 seconds with all parameters visible.
4. Confirm `transaction_id`, `value`, and `currency` appear on the `donation_completed` event. If `value` is blank, the GTM tag's parameter mapping is wrong — fix in GTM.

## Phase 6 — publish the container

1. GTM → **Submit** (top-right).
2. Version name: `Initial baseline — BSUSA events + GA4 ecommerce mapping`.
3. Version description: paste the commit SHA of the migration PR.
4. **Publish**.
5. Note the version number — this is what's live.

## Phase 7 — cut over the website

**Do not do this step until Phases 1–6 all pass.**

1. In the GitHub repo settings → Secrets and variables → Actions → New repository secret.
2. Name: `NEXT_PUBLIC_GTM_ID`
3. Value: the new container ID from Phase 1, step 3 (e.g. `GTM-ABC123`).
4. Save.
5. Trigger a rebuild — any push to `master`. The CI workflow bakes the env var into the static bundle on build.
6. Wait for GH Actions `deploy` to go green + CF invalidation to settle (~1 minute each).
7. Hard-reload `https://www.betterstartusa.org/` and inspect DevTools → Network → filter `gtm.js?id=`. Confirm the new ID is loaded.

Until Phase 7 runs, the site continues loading the old `GTM-KRPBP963`. This is deliberate — the env-var swap is the only control surface for cutover, so a bad GTM config in the new container can be reverted by removing the GH secret without a code change.

## Phase 8 — Google Ads conversion import

Only after Phase 5 has shown real `donation_completed` events in GA4 DebugView.

Follow [`google-ads-conversion-setup.md`](./google-ads-conversion-setup.md)
sections **3** (mark `donation_completed` as a GA4 key event) and **4**
(import into Google Ads as a Purchase conversion). Nothing in that doc
changes from the migration.

## Phase 9 — decommission old container

Only after 2–3 weeks of stable data from the new container.

1. In the old `GTM-KRPBP963` container, pause publishing. Do not delete — leave it as an archive for 90 days.
2. Confirm no site references the old ID (`git grep GTM-KRPBP963 — should return only docs that reference history).
3. After 90 days with no regressions, revoke the personal account's access to the old container.

## Rollback

At any point during cutover:

- **Problem detected after Phase 7**: delete the `NEXT_PUBLIC_GTM_ID` GH secret → push an empty commit → rebuild. Next build silently omits the GTM loader. Site functions normally, donations still record on the backend (settlement is independent of analytics), only analytics stops.
- **Problem in new container tag config**: revert to a previous version in GTM (Admin → Versions → Publish).
- **Problem in GA4 ingestion**: GA4 config lives server-side at Google; nothing to roll back here. If the GA4 property itself became un-admin'd during the migration, the Workspace admin escalation path is the same as for GTM.

---

## Manual fallback — building the container from scratch

If `gtm-container-export.json` won't import cleanly, build it by hand. ~25 minutes.

### Variables (10) — all Data Layer variables

| Variable name | Data Layer Variable Name | Default |
|---|---|---|
| `DL - transaction_id` | `transaction_id` | — |
| `DL - value` | `value` | — |
| `DL - currency` | `currency` | `USD` |
| `DL - donor_type` | `donor_type` | — |
| `DL - contribution_type` | `contribution_type` | — |
| `DL - frequency` | `frequency` | — |
| `DL - is_test` | `is_test` | `false` |
| `DL - campaign` | `campaign` | — |
| `DL - inbox` | `inbox` | — |
| `DL - page` | `page` | — |

Variables → New → Data Layer Variable. Version 2 (default).

### Triggers (9) — all Custom Event triggers with Exact-match

Triggers → New → Custom Event. Exact match (not regex). Uncheck "Use regex matching".

| Trigger name | Event name (exact) |
|---|---|
| `CE - donation_completed` | `donation_completed` |
| `CE - organization_donation_completed` | `organization_donation_completed` |
| `CE - donation_subscription_started` | `donation_subscription_started` |
| `CE - donation_checkout_initiated` | `donation_checkout_initiated` |
| `CE - email_contact` | `email_contact` |
| `CE - apply_submitted` | `apply_submitted` |
| `CE - volunteer_application_submitted` | `volunteer_application_submitted` |
| `CE - partner_inquiry_submitted` | `partner_inquiry_submitted` |
| `CE - major_gift_inquiry_submitted` | `major_gift_inquiry_submitted` |

**IMPORTANT**: do NOT also create triggers for the `_test`-suffixed event names. Those events fire from test-mode builds only; the absence of a matching trigger ensures GA4 never sees them in production-trigger reporting.

### Tags (10 total)

**GA4 - Config** (1):
- Tag type: Google Analytics: GA4 Configuration (**use "Google tag" if newer UI**)
- Measurement ID: `G-16MNJQJTSE`
- Send a page view event: **ON**
- Trigger: **All Pages — Page View** (built-in)

**GA4 - Event — donation_completed** (primary conversion):
- Tag type: Google Analytics: GA4 Event
- Configuration Tag: **GA4 - Config** (select from dropdown)
- Event Name: `donation_completed`
- Event Parameters:
  - `transaction_id` → `{{DL - transaction_id}}`
  - `value` → `{{DL - value}}`
  - `currency` → `{{DL - currency}}`
  - `donor_type` → `{{DL - donor_type}}`
  - `contribution_type` → `{{DL - contribution_type}}`
  - `frequency` → `{{DL - frequency}}`
- Trigger: `CE - donation_completed`

**GA4 - Event — organization_donation_completed** (segmentation only — NOT a conversion):
- Same shape, Event Name `organization_donation_completed`, Trigger `CE - organization_donation_completed`.

**GA4 - Event — donation_subscription_started**:
- Event Name `donation_subscription_started`, same param set, Trigger `CE - donation_subscription_started`.

**GA4 - Event — donation_checkout_initiated**:
- Params: `value`, `currency`, `donor_type`, `contribution_type`, `frequency`, `campaign`.
- Trigger `CE - donation_checkout_initiated`.

**GA4 - Event — email_contact** (secondary only):
- Params: `inbox`, `page`.
- Trigger `CE - email_contact`.

**GA4 - Event — apply_submitted**, **volunteer_application_submitted**, **partner_inquiry_submitted**, **major_gift_inquiry_submitted**:
- No parameters.
- Each triggers on its matching custom event.

### Common pitfalls (watched for during the audit)

- **Regex trigger match**: Custom Event triggers default to non-regex. **Keep it that way.** If an operator enables regex match and types `donation_completed` without anchors, it would match `donation_completed_test` too → test-mode events would flow into prod → double-count + skewed Smart Bidding.
- **`gtag('config', 'G-...')` elsewhere on the site**: there must be exactly one GA4 Configuration tag. If someone adds a `gtag.js` script tag elsewhere (e.g. via a marketing tool), it will double-fire page_view. Our `_document.tsx` no longer defines a gtag shim.
- **Variable name typos**: data layer variable names are case-sensitive and must match the keys emitted from `lib/analytics.ts`. If you rename anything in that file, update the variable here.

## Phase 6 — validate conversion tracking WITHOUT a real payment

### Why the earlier guidance was wrong

An earlier revision of this doc told the operator to push an **un-suffixed** `donation_completed` event to production from DevTools with `is_test: true` in the payload, and relied on Google Ads filtering by that field.

That is not safe. The payload's `is_test` is a dataLayer field — Google Ads conversion imports are configured by event **name**, not by payload fields. A conversion action imported on `donation_completed` would accept any push of that event name regardless of the `is_test` value, and could count the synthetic push as a real conversion.

### The two-part isolation this container now provides

1. **Dedicated `_test`-suffixed event names** for the four conversion-significant events (`donation_completed`, `organization_donation_completed`, `donation_subscription_started`, `donation_checkout_initiated`). The container exports a matching trigger + GA4 Event tag for each:
   - `CE - donation_completed_test` → `GA4 - donation_completed_test` (sends event name `donation_completed_test` to GA4)
   - same shape for the other three
2. **Google Ads conversion import is configured on the un-suffixed event name only** (Phase 7 §4). `donation_completed_test` is a different event name; Google Ads cannot import it as a conversion no matter how many times it fires.

This aligns with how the site already works: when the production build is rebuilt with a Stripe TEST publishable key (e.g. for staging), `suffixForMode` in `lib/analytics-core.mjs` automatically appends `_test` to the event name. Production (pk_live_) emits the un-suffixed name; staging or local emits the suffixed name. The isolation is end-to-end: the same codepath that fires on a real donation also fires in the console test, just with a different final event name.

### Non-payment validation procedure

This procedure runs against a **local build** of the site configured with the new GTM container ID. It never touches production, and never emits the un-suffixed `donation_completed` event.

#### Step 6.1 — prepare a local build with the new container

```bash
cd ~/Desktop/Projects/Active/Development/BSUSA
NEXT_PUBLIC_GTM_ID=GTM-XXXXXXX \
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY="" \
  NEXT_PUBLIC_DONATION_API_URL="" \
  npm run build
npx next start -p 3100
```

- `NEXT_PUBLIC_GTM_ID=GTM-XXXXXXX` — your new container ID.
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=""` — empty forces `isTestModeFromPk` to return true, so if any in-page code DID fire an auto event, it would be named `_test`-suffixed. Safe default for local.
- `NEXT_PUBLIC_DONATION_API_URL=""` — empty disables the success page's backend verification call, so visiting `/donate/success/` won't fire anything automatically.

#### Step 6.2 — verify Preview is wired to the NEW container (not GTM-KRPBP963)

A successful Tag Assistant "connected" banner is not proof. The connection check lives in the DOM of the page you're previewing. Three independent checks:

1. In the new container's workspace, click **Preview**. Enter `http://localhost:3100/donate/success/` and Connect.
2. In the opened Chrome tab (where the localhost site loads), open DevTools → Application → Cookies. You should see a cookie named `gtm_auth` or `gtm_preview` keyed to the new container ID (`GTM-XXXXXXX`). If the cookie is for `GTM-KRPBP963` or absent, preview is pointing at the wrong container — close and re-launch from the new container's workspace.
3. In DevTools → Console, evaluate:
   ```js
   Object.keys(window.google_tag_manager || {}).filter((k) => k.startsWith('GTM-'))
   ```
   Must return `["GTM-XXXXXXX"]` — the new container ID. If it returns `["GTM-KRPBP963"]` or includes both, the local build picked up the wrong env var or Preview isn't attached — re-check the `NEXT_PUBLIC_GTM_ID` value used in the build.
4. In DevTools → Network, filter by `gtm.js`. The request URL must be `https://www.googletagmanager.com/gtm.js?id=GTM-XXXXXXX&gtm_auth=…&gtm_preview=…`. The `gtm_auth` and `gtm_preview` query parameters are what tell gtm.js to serve the Preview workspace instead of the published version.

Do not proceed until all four checks confirm the new container.

#### Step 6.3 — fire a synthetic test event

In the localhost tab's DevTools → Console:

```js
window.dataLayer.push({
  event: 'donation_completed_test',
  transaction_id: 'TEST-GTM-CHECK-' + Date.now(),
  session_id:    'TEST-GTM-CHECK-' + Date.now(),
  value: 0.01,
  amount_usd: 0.01,
  currency: 'USD',
  frequency: 'one_time',
  donor_type: 'individual',
  contribution_type: 'charitable_donation',
  is_test: true
});
```

Switch to the Tag Assistant tab and confirm:
- **Trigger** `CE - donation_completed_test` matched. If it says "not fired", the EVENT built-in variable isn't enabled — Admin → Built-in Variables → Configure → Event.
- **Tag** `GA4 - donation_completed_test` fired. Click it → parameters: `transaction_id = TEST-GTM-CHECK-…`, `value = 0.01`, `currency = USD`, `donor_type = individual`, `contribution_type = charitable_donation`, `frequency = one_time`.
- **No** other GA4 tag fired. Critically: `GA4 - donation_completed` (the un-suffixed production tag) must NOT appear in the fired list. If it does, something is matching the test event name against the un-suffixed trigger — check that your custom-event triggers have "Use regex matching" **off**.

#### Step 6.4 — verify delivery in GA4 DebugView (property `G-16MNJQJTSE`)

GA4 Admin → DebugView. Within ~15 seconds:
- Event `donation_completed_test` appears with the full parameter set.
- Click the event → confirm `transaction_id`, `value: 0.01`, `currency: "USD"`, `donor_type: "individual"`, `contribution_type: "charitable_donation"`, `frequency: "one_time"`.
- No `donation_completed` (un-suffixed) event arrives from this session.

#### Step 6.5 — verify Google Ads cannot import the test event as a conversion

In Google Ads → Tools → Conversions → the "Donation (donation_completed)" conversion action:
- Event source: GA4 property `G-16MNJQJTSE`.
- Event name: **`donation_completed`** (exact match, un-suffixed).
- Nothing matches `donation_completed_test`. The Conversions report should NOT show any new entry from this test.

#### Step 6.6 — same pattern for the other three conversion events

Replace the `event` field in the Step 6.3 snippet with:
- `organization_donation_completed_test` — must fire `GA4 - organization_donation_completed_test` only.
- `donation_subscription_started_test` — must fire `GA4 - donation_subscription_started_test` only.
- `donation_checkout_initiated_test` — must fire `GA4 - donation_checkout_initiated_test` only (also add a `campaign: 'console-test'` field).

For the non-conversion events (`email_contact`, `apply_submitted`, `volunteer_application_submitted`, `partner_inquiry_submitted`, `major_gift_inquiry_submitted`), no `_test` tag exists because these are not conversion targets. Push with the normal event name; the un-suffixed GA4 tag will fire as intended. Example:

```js
window.dataLayer.push({
  event: 'apply_submitted',
  is_test: true
});
```

This is safe because `apply_submitted` is not a Google Ads conversion.

#### Step 6.7 — what Phase 6 does NOT exercise

The console `dataLayer.push` manual tests confirm the GTM container end-to-end but don't re-exercise `lib/analytics.ts`'s own call to `trackDonationCompleted(...)`. Code-level coverage for the suffixing logic lives in `lib/analytics-core.test.mjs` (14 node:test cases); the backend session-verification path is covered by `donation-backend/test/*`. Together with the console test, this covers the full chain without a real payment.

## Phase 7 — publish the container and swap on production

Only after every step of Phase 6 is green:

1. GTM workspace → **Submit** → **Create Version** with a description, e.g. "Initial import — adopt BSUSA ownership; includes isolated `_test` tags for non-payment validation."
2. **Publish**.
3. In the repo: add `NEXT_PUBLIC_GTM_ID=GTM-XXXXXXX` as a GitHub Actions repository secret (Settings → Secrets and variables → Actions → New repository secret). Also mirror it into the `production` environment's secrets so the environment branch-policy gating stays authoritative.
4. **Configure the Google Ads conversion import**, keyed to the un-suffixed event name:
   - Google Ads → Tools → Conversions → **+New conversion action**.
   - Source: Google Analytics 4 (GA4) events.
   - Property: the one tied to `G-16MNJQJTSE`.
   - Event: **`donation_completed`** (un-suffixed exact match).
   - Category: Donation.
   - Value: use the GA4 event's `value` (don't set a fixed value).
   - Count: Every.
   - Attribution model: Data-driven (default).
   - Save. **Do not create a parallel conversion on `donation_completed_test`.**
5. Merge PR #13. The master push triggers a production deploy that rebuilds with the new container id and syncs to S3 + CloudFront invalidates.
6. Verify production:
   - `curl -s https://www.betterstartusa.org/ | grep -oE "GTM-[A-Z0-9]+"` returns the new ID. The old `GTM-KRPBP963` must be gone from the HTML.
   - Open `https://www.betterstartusa.org/` in a clean browser profile; DevTools → Network filtered by `gtm.js` shows the new container loading. The old container URL (`?id=GTM-KRPBP963`) must NOT appear.
   - DevTools → Console: `Object.keys(window.google_tag_manager).filter(k => k.startsWith('GTM-'))` returns exactly `["GTM-XXXXXXX"]`.
   - GA4 → Realtime: a `page_view` event appears for your test pageload.
7. **Confirm the old container is no longer referenced**. Grep the deployed bundle:
   ```bash
   curl -s https://www.betterstartusa.org/_next/static/chunks/pages/_app-*.js | grep -c 'GTM-KRPBP963'
   ```
   Must return `0`.

**Rollback**: set `NEXT_PUBLIC_GTM_ID=GTM-KRPBP963` in the same repo secret, then from Actions → Deploy to AWS S3 and CloudFront → **Run workflow** → type `deploy` in the confirm field → Run. CloudFront invalidation finishes in ~2 minutes. The old container regains control.

## Phase 8 — do NOT replay historical donations

The $10 live donation on **cs_live_a0Q5GdwJ7DGYWrs1VwthUKi7fhJcgnoEOFv6vKrbb4J4vfWw4n4xo1jcA5** (2026-12-15 01:10 UTC) was settled correctly by Stripe and the backend, and the browser DID emit the correct `donation_completed` dataLayer event — but it reached the pre-migration container which had no matching tag, so GA4 didn't record the event or import it to Google Ads.

**Do not retroactively push this `transaction_id` from DevTools after the new container is live.** Google Ads doesn't dedupe by `transaction_id` for events arriving more than ~90 minutes apart, and GA4 timestamps would be wrong. The donation itself is captured in Stripe + the donations DynamoDB table; the analytics attribution is lost for this one.
