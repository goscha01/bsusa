# Analytics privacy audit — Community Opportunities

> Response to the 2026-12-17 operator amendment §3 ("Additional analytics
> privacy verification"). Audits what GA4, GTM, Enhanced Measurement and
> advertising tags automatically collect on BSUSA pages, identifies the
> privacy exposure for sensitive opportunity content, and documents the
> restrictions now shipped in PR-B.

## 1. What is automatically collected

The BSUSA site currently loads **Google Tag Manager** (`NEXT_PUBLIC_GTM_ID`)
on every page via [pages/_document.tsx](../pages/_document.tsx). Inside
that container the operator has configured a **Google Analytics 4 (GA4)
config tag** (the `GA4 Configuration` tag type — see the live container
export in [docs/gtm-container-export.json](../docs/gtm-container-export.json)).

By default, loading the GA4 config tag means the following is collected on
**every page view**, with no custom event push required:

| Field | Source | Notes |
|---|---|---|
| `page_location` | `window.location.href` | Full URL including path and query — captures `/opportunities/adaptive-swimming/` verbatim. |
| `page_title` | `document.title` | Captures the localized opportunity title ("Free Adaptive Swimming Lessons for Children with Autism"). |
| `page_referrer` | `document.referrer` | The URL of the previous page in the SAME browser history. When the user navigates FROM an opportunity page to any other page where GA4 is active, the opportunity URL ends up here. |
| `language` | `navigator.language` | Browser language. Not sensitive on its own. |
| `screen_resolution` | `screen.width/height` | Not sensitive. |
| Device + UA fields | `navigator.userAgent` | Not sensitive on its own. |

Additionally, if **Enhanced Measurement** is enabled on the GA4 property
(this is the default in the GA4 admin UI, and I cannot verify it from the
code — it's a property-level setting in GA4), the following auto-collect:

| Enhanced-measurement event | Auto-collects |
|---|---|
| `page_view` | Same as above (always on). |
| `scroll` | 90%-scrolled milestone. No URL leak beyond what `page_view` already sends. |
| `click` (outbound) | `link_url`, `link_domain`, `link_classes`, `link_id`, `link_text`. For outbound links from an opportunity page (e.g. the "Provider website" link to `swimrightmarjcc.org`), the event carries the destination URL and the surrounding page URL. |
| `view_search_results` | Query parameter `q` from the page URL if present. Not applicable to us today. |
| `video_start/progress/complete` | Video engagement. Not applicable to opportunity pages today. |
| `file_download` | PDF/zip/etc. download clicks. Not applicable to opportunity pages. |
| `form_start`, `form_submit` | **Only emitted if the GA4 property has the "Form interactions" beta enabled, AND form elements match the heuristic matchers.** In PR-C the real application form on `/opportunities/<slug>/` will trip these heuristics unless restricted. |

Advertising / Google Ads: in addition, any Google Ads remarketing tags
configured in the container (there is at least one — check the container
export) can attach the `page_location` and `page_title` to remarketing
audience membership. If the operator has imported GA4 "donation_completed"
as a conversion, Google Ads consumes the full enhanced-ecommerce event
including `page_location` at the time of conversion.

**Net effect, in the WITHOUT-RESTRICTIONS state**: every visit to
`/opportunities/adaptive-swimming/` would send, at minimum,
`page_location` + `page_title` + `page_referrer` to GA4 (and to any Ads
tags linked to it), and any outbound link click on that page would send
`link_url` + the containing `page_location` to GA4. The page title
explicitly discloses "Children with Autism" and the URL slug is
`adaptive-swimming`. **This is a direct and unacceptable transmission of
disability-related associations tied to the user's GA4 client_id.**

## 2. Restrictions shipped in PR-B

Three layered controls, implemented end-to-end in the frontend. The
backend emits no analytics — it is only user-facing tracking that is
scoped.

### 2.1 GTM loader gated at SSG time

[pages/_document.tsx](../pages/_document.tsx) now classifies the SSG
route pattern at build time. For routes matching
`/^\/(ru\/|es\/)?opportunities(\/|$|\[)/`:

- The GTM bootstrap script is **not injected** into the page's static
  HTML. `gtm.js` never loads on these pages. `document.dataLayer` exists
  (as a stub array) but no consumer reads it.
- Consequence: `page_view` is never emitted. Enhanced Measurement does
  not run. Outbound click and form heuristics do not run. Advertising
  tags configured in the container do not fire.
- Verification: inspect the built HTML at
  `out/opportunities/adaptive-swimming/index.html` — no `<script src="https://www.googletagmanager.com/gtm.js">` tag is present. Non-opportunity pages (e.g. `out/donate/index.html`) retain the GTM loader
  unchanged.

### 2.2 Referrer policy

Same route match in [pages/_document.tsx](../pages/_document.tsx) emits
`<meta name="referrer" content="origin">`. This affects both HTTP
`Referer` headers on outbound requests AND `document.referrer` on the
destination page:

- When a user navigates FROM an opportunity page to any other page
  (same origin or cross-origin), the destination sees only
  `https://www.betterstartusa.org/` in `document.referrer` — never the
  opportunity path.
- Consequence: when GA4 subsequently runs on `/donate/` or any other
  non-sensitive page, `page_referrer` resolves to just the origin, not
  the opportunity URL. The opportunity URL cannot leak this way.

### 2.3 Full-document navigation at the sensitive/non-sensitive boundary

Clearing `window.dataLayer` does NOT stop a live `gtag.js` instance from
sending events on SPA navigation — Enhanced Measurement installs its
own `history` listener and reads `document.title` / `window.location`
directly, with no reliance on dataLayer. The only way to fully neutralize
a loaded gtag instance is to replace it with a fresh page load.

[pages/_app.tsx](../pages/_app.tsx) `useBoundaryNavGuard` forces a
full-document navigation on every boundary crossing:

- **Click interception** on same-origin `<a>` elements (including every
  Next.js `<Link>`). Modifier-click, middle-click, and `target="_blank"`
  behave as normal. A left-click to a path with a different sensitivity
  classification triggers `window.location.assign(href)` instead of the
  default SPA transition.
- **Programmatic nav** via `router.push` / `router.replace` is
  intercepted through `routeChangeStart`. The handler aborts the SPA
  transition (Next.js supports this via a thrown sentinel string) and
  substitutes `window.location.assign(url)`.
- **Back/forward navigation** across the boundary is detected with
  `popstate` and triggers `window.location.reload()` on the destination
  so gtag is re-initialized in the destination's privacy posture.

Consequences:

- Entering a sensitive page from any other page unloads the live
  `gtag.js` instance. The sensitive HTML doesn't inject GTM. No `page_view`
  is sent for the opportunity URL — not even by Enhanced Measurement
  auto-events.
- Leaving a sensitive page triggers a fresh gtag bootstrap on the
  destination. The destination's `document.referrer` is populated from
  the browser, but the opportunity page sets `<meta name="referrer"
  content="origin">`, so the browser sends only
  `https://www.betterstartusa.org/` — path stripped.

This is the primary defense. The GTM-not-loaded gate in §2.1 plus the
referrer policy in §2.2 would be insufficient on their own without this
boundary-crossing hard nav, because gtag persists across SPA
transitions regardless of which page loads it.

### 2.4 Mailto-click tracking exempts sensitive routes

The global mailto-click listener in [pages/_app.tsx](../pages/_app.tsx)
short-circuits when `window.location.pathname` matches a sensitive
route. The opportunity-detail "Email us about this opportunity" CTA
does not emit an `email_contact` event. The `page` field it would have
emitted would have been `/opportunities/adaptive-swimming/`, so the
whole event is suppressed.

### 2.5 Custom `opportunity_viewed` event

The `trackOpportunityViewed()` helper in
[lib/analytics.ts](../lib/analytics.ts) remains in the codebase (added
in PR-A). It carries no slug, no identifiers — just the event name. On
opportunity pages, calling it pushes to the stub dataLayer which is
then dropped per §2.1/§2.3. The call is retained in case GTM is ever
re-enabled on opportunity pages under a separate privacy-reviewed
configuration; today it fires into the void by design.

## 3. Preserved: donation conversion tracking

Explicitly unchanged, per the amendment:

- `/donate` and `/donate/success` continue to load GTM and emit the
  full donation funnel (`donation_checkout_initiated`,
  `donation_completed`, `donation_subscription_started`,
  `organization_donation_completed`).
- Stripe test-mode suffix logic (`_test` event suffix) unchanged.
- Server-verified conversion dedupe unchanged.
- Google Ads primary-conversion imports unchanged.

## 4. Verification checklist

### Code-level (CI)

- [x] `out/opportunities/adaptive-swimming/index.html` contains no
      `https://www.googletagmanager.com/gtm.js` reference.
- [x] `out/opportunities/adaptive-swimming/index.html` contains
      `<meta name="referrer" content="origin"/>`.
- [x] `out/donate/index.html` continues to contain the GTM bootstrap.
- [x] `out/opportunities/adaptive-swimming/index.html` emits only the
      minimal `window.dataLayer = window.dataLayer || [];` stub.
- [x] All RU + ES opportunity variants show identical behavior.
- [x] `pages/_app.tsx` `useBoundaryNavGuard` intercepts click + router
      events + popstate.

### Live-browser verification (reviewer, DevTools Network tab)

Per the 2026-12-17 amendment §2, verify the following navigation
scenarios WITHOUT any `/g/collect`, `/r/collect`, `/doubleclick.net`, or
`googleadservices.com` request carrying an opportunity URL or title:

1. **Direct navigation** to `/opportunities/adaptive-swimming/`. Expect
   no outbound hits to `google-analytics.com`, `googletagmanager.com`,
   `doubleclick.net`, or `googleadservices.com`. gtag.js URL should not
   appear in the Network tab at all.
2. **Homepage → opportunity page (SPA click)**. Expect: initial
   homepage load fires `page_view` for `/`, then the Link click
   triggers a FULL-PAGE navigation (Network tab shows a new document
   load for `/opportunities/adaptive-swimming/`). No `page_view` fires
   for the opportunity URL. No gtag hit of any kind originating from
   the opportunity page.
3. **Donation page → opportunity page (SPA click)**. Expect same
   behavior as #2.
4. **Opportunity page → donation page (click)**. Expect FULL-PAGE
   navigation to `/donate/`. `page_view` fires for `/donate/`;
   `page_referrer` value is `https://www.betterstartusa.org/` (origin
   only), NOT the opportunity URL.
5. **Navigation between localized opportunity pages**
   (`/opportunities/adaptive-swimming/` → `/ru/opportunities/adaptive-swimming/`).
   Both pages are sensitive — no boundary crossing — SPA nav is fine
   (no gtag loaded anyway).
6. **Application submission** (once PR-C ships the real form). Expect
   `opportunity_application_submitted` custom event pushed to
   `dataLayer` but NO `/g/collect` request transmits it because GTM is
   not loaded on this page.
7. **Browser back/forward across boundary**. Expect: `popstate` is
   detected and `window.location.reload()` triggers a full page refresh
   of the destination. gtag re-initializes with correct referrer.

### Operator actions (not blocking PR-B)

1. In GA4 Admin → Data Streams → Enhanced measurement, **disable "Form
   interactions"** property-wide, OR add `/opportunities/*` to the
   "Pages to exclude from measurement" list. The GTM gate above already
   prevents this on opportunity pages, but belt-and-braces disables the
   GA4 UI setting entirely so a future change to GTM cannot accidentally
   reach the form-interaction tracker.
2. In GA4 Admin → Data settings → Data redaction, enable "Email",
   "Phone number" (default). Not opportunity-specific but relevant for
   all forms.
3. In Google Ads, verify that no remarketing audience is scoped to
   `pagePath contains /opportunities`. If one exists, delete it.
4. Review [docs/gtm-container-export.json](../docs/gtm-container-export.json)
   and confirm no Trigger uses `page_location` as a match condition
   against opportunity URLs. (A grep for `opportunities` in the current
   container export returns zero results, so this is informational only.)

### Operator actions (not blocking PR-B)

1. In GA4 Admin → Data Streams → Enhanced measurement, **disable "Form
   interactions"** property-wide, OR add `/opportunities/*` to the "Pages
   to exclude from measurement" list. The GTM gate above already prevents
   this on opportunity pages, but belt-and-braces disables the GA4 UI
   setting entirely so a future change to GTM cannot accidentally reach
   the form-interaction tracker.
2. In GA4 Admin → Data settings → Data redaction, enable "Email",
   "Phone number" (default). Not opportunity-specific but relevant for
   all forms.
3. In Google Ads, verify that no remarketing audience is scoped to
   `pagePath contains /opportunities`. If one exists, delete it.
4. Review [docs/gtm-container-export.json](../docs/gtm-container-export.json)
   and confirm no Trigger uses `page_location` as a match condition
   against opportunity URLs. (A grep for `opportunities` in the current
   container export returns zero results, so this is informational only.)

## 5. Residual risks (acknowledged + not mitigated in PR-B)

- **Server access logs**. CloudFront logs full request URLs including
  `/opportunities/adaptive-swimming/`. These logs are stored in the
  operator's AWS account and are not shared externally. No change here.
- **Server-side IDS/monitoring**. AWS WAF, if added later, would log
  request paths. Configure allowlisted-path logging if sensitivity
  concerns escalate.
- **Browser history + search indices**. The opportunity URL is public and
  indexable. It appears in browser history, search engines, and link
  previews. This is intentional — public discoverability is the whole
  point of the catalog. Users who want privacy from search engines can
  rely on their browser's incognito mode; we cannot help them further
  without hiding the content.
- **Operator-added future tags**. If the operator later adds a new
  advertising tag to the GTM container without reviewing this document,
  it will inherit the `/opportunities/*` gate (GTM doesn't load) but a
  non-GTM third-party script added directly to `_document.tsx` could
  bypass the gate. Add any such script behind the same `isSensitive`
  check.

## 6. Followups (post-PR-B)

- PR-C ships the real application form. Add a `data-noanalytics="true"`
  attribute scaffold on the opportunity application form container so
  if GA4 "Form interactions" is ever enabled property-wide, operators
  can still exclude these forms by matching that attribute in the GA4
  property settings.
- PR-D ships the admin UI at `/admin/*`. Classify `/admin/*` as
  sensitive too (admin workflow must not leak to GA / Ads). Extend
  `isSensitivePathname` in [pages/_document.tsx](../pages/_document.tsx).
