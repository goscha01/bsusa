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
