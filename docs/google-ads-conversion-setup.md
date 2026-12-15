# Google Ads conversion setup — operator guide

Step-by-step configuration for linking the BSUSA donation funnel to
Google Ads conversion reporting. No code changes required on the website
after this PR — just dashboard configuration in GA4 + Google Ads.

**Status**: GA4 → Google Ads is the approved **primary** method (per the
Dec 14 spec). Offline conversion upload is deferred.

---

## 0. Prerequisites

- Google Analytics 4 property attached to the site via the BSUSA-owned
  GTM container. The container ID is injected into the Next.js build at
  compile time from the `NEXT_PUBLIC_GTM_ID` environment variable — see
  [`gtm-migration-checklist.md`](./gtm-migration-checklist.md) for the
  current cutover status and container ID.
- Google Ads account with billing active.
- Admin access to both GA4 and Google Ads dashboards.
- GTM Preview access.

---

## 1. GA4 side — events the site produces

| Event name (prod) | Event name (test) | Purpose | Expected params |
|---|---|---|---|
| `donation_completed` | `donation_completed_test` | **PRIMARY** — verified donation | `transaction_id`, `value`, `currency`, `donor_type`, `contribution_type`, `frequency`, `is_test` |
| `organization_donation_completed` | `organization_donation_completed_test` | Segmentation only | same as above |
| `donation_subscription_started` | `donation_subscription_started_test` | Onboarding milestone | same as above |
| `donation_checkout_initiated` | `donation_checkout_initiated_test` | Funnel step | `value`, `currency`, `donor_type`, `frequency`, `campaign` |
| `email_contact` | `email_contact` (no suffix) | Secondary | `inbox` ∈ {donations, help, info, other}, `page` |
| `apply_submitted` | `apply_submitted` | Immigrant application confirmed by backend | — |
| `volunteer_application_submitted` | same | Volunteer application confirmed | — |
| `partner_inquiry_submitted` | same | Partner inquiry confirmed | — |
| `major_gift_inquiry_submitted` | same | Major-gift inquiry confirmed | — |

**Test-mode isolation** works because `donation_completed` becomes
`donation_completed_test` whenever the frontend is built with a
`pk_test_` publishable key. Since Google Ads conversion imports (step 3
below) are configured on the un-suffixed event name only, test-mode
checkouts cannot be imported as real conversions. Secondary belt-and-
braces: test-mode `transaction_id` values start with `cs_test_`, so a
GA4 Explore filter on that substring also isolates them.

---

## 2. GTM configuration — one-time setup

For each event in the "Event name (prod)" column above:

1. GTM → Tags → New → Tag Configuration → **Google Analytics: GA4 event**.
2. Measurement ID: the GA4 property's measurement ID (`G-…`).
3. Event Name: paste the exact event name (e.g. `donation_completed`).
4. Event Parameters: pass through the matching params from the dataLayer.
   Recommended mapping for `donation_completed`:
   - `transaction_id` → `{{DL - transaction_id}}`
   - `value` → `{{DL - value}}`
   - `currency` → `{{DL - currency}}`
   - `donor_type` → `{{DL - donor_type}}`
   - `contribution_type` → `{{DL - contribution_type}}`
   - `frequency` → `{{DL - frequency}}`
5. Trigger → New → **Custom Event**. Event name = exact literal (e.g.
   `donation_completed`). **NOT** regex; NOT `.*_completed`. The strict
   match is what keeps `donation_completed_test` out of production.

Repeat for `organization_donation_completed`, `donation_subscription_started`,
etc. For `email_contact`, use the same pattern — a tag with event name
`email_contact` and the `inbox` + `page` parameters mapped through.

### GTM variables needed

If they don't already exist, create Data Layer Variables for each
param name: `transaction_id`, `value`, `currency`, `donor_type`,
`contribution_type`, `frequency`, `is_test`, `inbox`, `page`.

GTM → Variables → User-Defined → New → Data Layer Variable. Name it
`DL - transaction_id` etc. Data Layer Variable Name = the param name.

### Submit the GTM container

Publish the container. Only published changes affect production.

---

## 3. GA4 side — mark events as key events

For each event that will drive a Google Ads conversion:

1. GA4 → Admin → Data display → **Key events**.
2. Click "New key event" → paste the event name (e.g. `donation_completed`).
3. Save.

Repeat for `donation_completed` only (primary), plus **optionally**:
- `apply_submitted` — if a separate Google Ads campaign is optimizing
  for immigrant-assistance applications.
- `volunteer_application_submitted` — if a volunteer campaign exists.
- `partner_inquiry_submitted` — if a partner campaign exists.
- `major_gift_inquiry_submitted` — if a major-gift campaign exists.

Do **NOT** mark `organization_donation_completed` or
`donation_subscription_started` as key events. They are segmentation
signals, not conversions — marking them would double-count real
donations (every org donation would fire both `donation_completed` AND
`organization_donation_completed`, and Google Ads bidding would be
distorted).

Do **NOT** mark `email_contact` as a key event. It's a secondary signal.

Mark event as "Default conversion value": leave unchecked. The `value`
parameter is set per-event from the Stripe `amount_total` so Smart
Bidding uses the actual donation amount.

---

## 4. Google Ads conversion action — import from GA4

1. Google Ads → Tools → **Conversions** → New conversion action →
   **Import** → Google Analytics 4 properties → **Web**.
2. Select the GA4 property, pick `donation_completed` from the list.
   (If it doesn't appear, make sure it has at least 1 event hit in GA4
   and that it was marked as a key event in step 3.)
3. Import.
4. Edit the imported conversion:
   - **Category**: Purchase (donations are a donation-type purchase)
   - **Value**: "Use different values for each conversion" → GA4 passes
     the `value` param with the actual USD amount.
   - **Count**: One (one conversion per click — a donor who donates
     twice from the same ad click gets counted once).
   - **Click-through conversion window**: 30 days
   - **View-through conversion window**: 1 day
   - **Attribution model**: Data-driven (default).
   - **Include in "Conversions"**: ON (this makes it a primary
     conversion that Smart Bidding will optimize toward).

Repeat for any other imported events you marked as key events in step 3
(apply_submitted etc.). **Each must use its own conversion goal** — do
NOT lump them into the donation campaign, or Google Ads will optimize
your donation budget toward whichever conversion happens most often
(usually applications, not donations).

### Campaign ↔ conversion goal mapping

Create a Google Ads **conversion goal set** per campaign purpose:

- **Donations campaign** → goal = `donation_completed` only.
- **Immigrant-assistance campaign** (if any) → goal = `apply_submitted`.
- **Volunteer campaign** (if any) → goal = `volunteer_application_submitted`.
- **Partner campaign** (if any) → goal = `partner_inquiry_submitted` or
  `major_gift_inquiry_submitted`.

Then on each campaign → Settings → Conversion goals → "Use account
default" OFF → "Choose conversion goals for this campaign" → tick the
relevant goal only.

---

## 5. Dedupe verification

The site is architected so the same `transaction_id` cannot fire the
conversion event more than once per browser:

- `pages/donate/success.tsx` calls `hasFiredCompletion(sid)` before
  pushing to the dataLayer.
- The marker is written to `localStorage` with a 30-day TTL and
  opportunistic GC.
- Refreshing the success page, reopening it in a new tab, or hitting
  browser back/forward does **not** re-fire.

### Manual verification (prod-safe)

1. Open Chrome in a fresh profile. Load `https://www.betterstartusa.org/`
   with GTM Preview attached.
2. Click Donate → submit a real small donation (e.g. $5).
3. On the success page, open DevTools → Application → Local Storage →
   look for `bsusa_gtm_completion_cs_live_...`. It should be present with
   a Unix-millis timestamp.
4. Refresh the success page. Look at GTM Preview Debug — the
   `donation_completed` tag should NOT re-fire on the reload.
5. GA4 → Reports → Realtime → confirm `donation_completed` fired exactly
   once with the correct `transaction_id` and `value`.

### GA4 deduplicates server-side too

GA4 uses `transaction_id` to deduplicate purchase events across the
ecommerce reporting surface. Two events with the same `transaction_id`
will be collapsed in GA4 reporting even if the browser-side dedupe fails.

---

## 6. Individual vs organization donor verification

Every donation event carries `donor_type` in {individual, organization}:

1. GA4 → Explore → Blank → Add dimension `Event name`, add dimension
   `donor_type`, add metric `Event count`.
2. Filter: `Event name` = `donation_completed`.
3. Table rows will split by donor_type. A healthy mix should show both
   values; absence of `organization` means the organization-donor flow
   isn't being used (expected until corporate outreach begins).

In Google Ads reporting, segment the imported conversion by **"Conversion
category"** or create a **custom dimension** from `donor_type` to
analyze corporate vs individual acquisition cost separately.

### Per-campaign bidding adjustments (optional)

If you want Google Ads Smart Bidding to value corporate donors
differently from individuals (they typically give more, so each should
be worth more to acquire):

1. Export conversion data from GA4 to BigQuery (or use the Google Ads
   conversion value rules UI).
2. Apply value adjustment: `donor_type = organization` → +100% (or
   whatever reflects actual avg gift ratio).

This is bidding tuning, not a prerequisite to launch.

---

## 7. Evidence captured in the PR

- `lib/analytics-core.test.mjs` — 14 passing tests covering inbox
  classification, test-mode flag, and event-name suffixing.
- Expected dataLayer payload for a verified individual donation of $25:
  ```json
  {
    "event": "donation_completed",
    "transaction_id": "cs_live_a0...",
    "session_id": "cs_live_a0...",
    "value": 25,
    "amount_usd": 25,
    "currency": "USD",
    "frequency": "one_time",
    "donor_type": "individual",
    "contribution_type": "charitable_donation",
    "is_test": false
  }
  ```
- Expected dataLayer payload for the same donor in test mode:
  ```json
  {
    "event": "donation_completed_test",
    "transaction_id": "cs_test_a0...",
    "value": 25,
    "is_test": true,
    "..."
  }
  ```
  — because the event name differs, this cannot land in the production
  conversion counter even if an operator mis-configures a GA4 filter.

---

## 8. Checklist to go live

- [ ] GTM tags configured for `donation_completed`, `organization_donation_completed`,
      `donation_subscription_started`, `email_contact` (+ any secondary conversions).
- [ ] GTM container published.
- [ ] GA4 key events created for `donation_completed` (+ any secondary conversions).
- [ ] Google Ads conversion action imported from GA4; category = Purchase;
      value = per-event from GA4; count = One.
- [ ] Conversion goal applied to the donation campaign (and ONLY the
      donation campaign if other campaigns use separate goals).
- [ ] Smoke donation confirmed in GA4 Realtime.
- [ ] 24h later, confirm conversion attribution shows up in Google Ads
      reporting (attribution has ~24h delay).
