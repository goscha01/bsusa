# BSUSA Platform Expansion — PR 0 Audit

> **Status**: Draft for board/owner approval. No production changes. No new paid
> infrastructure. Nothing in this document has been built.
> **Author**: Platform engineering (Claude)
> **Date**: 2026-12-09
> **Scope**: Pre-implementation audit for the transition from a four-program
> Ad-Grants content site to a two-track (Personal Integration + Economic
> Development) immigrant-services platform with a unified participant intake,
> role-scoped administrative dashboard, and professional-partner referral workflow.

---

## 0. Executive summary

- The live site at **https://www.bsusa.org** is a Next.js 14 **static export**
  deployed to S3 + CloudFront. It contains 4 program pages, an articles
  section, a mailto contact form, and a **live-but-test-mode** Stripe donation
  form. There is no server-side participant database, no authenticated user
  area, no admin dashboard.
- The legacy Supabase admin surface (`/login`, `/dashboard`, `/company/[id]`,
  `lib/supabase.ts`, membership/awards schema) was **removed in PR #1
  (2026-12-02)**. The Supabase project `rynxevsdruxautbigfbx` database is
  retained but no code references it.
- The expansion requires: 6 program pages (currently 4), a **persistent
  multi-step intake wizard with program-specific assessments**, a
  **centralized participant database with RLS and role scoping**, a
  **volunteer and partner access layer**, and a **referral/consent workflow** —
  none of which exist today.
- **Charitable solicitation (Florida FDACS CH#) is still pending** and gates
  anything involving fundraising. The Stripe flow is already in test mode
  behind two env vars. PR 1–3 (public site + intake) can proceed independently
  of FDACS; PR 5 (referrals) and live-mode donations cannot.
- **Hard constraints** the implementation must respect:
  1. **Preserve existing branding exactly** (navy `#0C2748` + red `#BF2034` +
     gold `#FFB21C`, Manrope, patriotic hero, circular emblem). Brand assets
     live in `public/`.
  2. **No automatic visa eligibility determinations**, no promise of
     immigration benefits, no $100k minimum. E-2 is an optional *educational*
     secondary branch — refer to independent attorneys.
  3. **No broker commissions**, **no paid lead distribution**, **no automatic
     participant handoff** to commercial parties. Business acquisition and
     mental-health referrals require **separate, specific consent**.
  4. **No sensitive PII in dataLayer/GA4** (no names, no emails, no mental-
     health selection, no immigration status, no financial detail).
  5. **No new paid infrastructure without approval**. Supabase free tier is
     adequate for launch participant volumes.

---

## 1. Phase 0 inspection — what exists today

### 1.1 Repository

- **Local path**: [c:\Users\HP\Desktop\Projects\Active\Development\BSUSA](../)
- **GitHub**: `goscha01/bsusa`, single-branch `master`, deploy-on-push.
- **Stack**: Next.js 14.2.31, React 18, Tailwind 3.3, TypeScript 5.2,
  `lucide-react` icons, `@stripe/stripe-js` + `@stripe/react-stripe-js` (embedded
  checkout). `output: 'export'` → pure static site, trailing slashes on.
- **No test framework**, no linter CI step (only `next build`), no e2e.

### 1.2 Route inventory

Routes present in [pages/](../pages/):

| Route                                           | File                                                                                   | Purpose                                 |
|-------------------------------------------------|----------------------------------------------------------------------------------------|-----------------------------------------|
| `/`                                             | [pages/index.tsx](../pages/index.tsx)                                                  | Hero + 4 program cards + donation CTA   |
| `/about/`                                       | [pages/about.tsx](../pages/about.tsx)                                                  | Mission, officers, registration, non-discrimination |
| `/articles/`                                    | [pages/articles/index.tsx](../pages/articles/index.tsx)                                | Articles index (Ad-Grants surface)      |
| `/articles/how-newcomer-orientation-works/`     | [pages/articles/how-newcomer-orientation-works.tsx](../pages/articles/how-newcomer-orientation-works.tsx) | Seed article |
| `/articles/how-career-pathways-works/`          | [pages/articles/how-career-pathways-works.tsx](../pages/articles/how-career-pathways-works.tsx) | Seed article |
| `/articles/how-hands-on-trade-training-works/`  | [pages/articles/how-hands-on-trade-training-works.tsx](../pages/articles/how-hands-on-trade-training-works.tsx) | Seed article |
| `/articles/how-small-business-support-works/`   | [pages/articles/how-small-business-support-works.tsx](../pages/articles/how-small-business-support-works.tsx) | Seed article |
| `/programs/newcomer-orientation/`               | [pages/programs/newcomer-orientation.tsx](../pages/programs/newcomer-orientation.tsx)  | Program page (Step 1)                   |
| `/programs/career-pathways/`                    | [pages/programs/career-pathways.tsx](../pages/programs/career-pathways.tsx)            | Program page (Step 2)                   |
| `/programs/hands-on-trade-training/`            | [pages/programs/hands-on-trade-training.tsx](../pages/programs/hands-on-trade-training.tsx) | Program page (Step 3)                |
| `/programs/small-business-support/`             | [pages/programs/small-business-support.tsx](../pages/programs/small-business-support.tsx) | Program page (Step 4)                |
| `/ways-to-help/`                                | [pages/ways-to-help.tsx](../pages/ways-to-help.tsx)                                    | Volunteer / partner / donation anchors  |
| `/donate/`                                      | [pages/donate/index.tsx](../pages/donate/index.tsx)                                    | Stripe donation form (test mode)        |
| `/donate/success/`                              | [pages/donate/success.tsx](../pages/donate/success.tsx)                                | Post-checkout success + GTM fire        |
| `/donate/cancel/`                               | [pages/donate/cancel.tsx](../pages/donate/cancel.tsx)                                  | Post-checkout cancel                    |
| `/contact/`                                     | [pages/contact.tsx](../pages/contact.tsx)                                              | Mailto-opening form                     |
| `/privacy/`                                     | [pages/privacy.tsx](../pages/privacy.tsx)                                              | Privacy policy                          |
| `/terms/`                                       | [pages/terms.tsx](../pages/terms.tsx)                                                  | Terms of service                        |

Total: **18 static routes**. All are prerendered at `next build`.

### 1.3 Shared components

| File                                           | Role                                                        |
|-----------------------------------------------|-------------------------------------------------------------|
| [components/Header.tsx](../components/Header.tsx)         | Sticky nav w/ programs dropdown + mobile menu + donate CTA  |
| [components/Footer.tsx](../components/Footer.tsx)         | Brand, explore links, EIN disclosure, FDACS card            |
| [components/Layout.tsx](../components/Layout.tsx)         | Thin wrapper: header + main + footer                        |
| [components/Logo.tsx](../components/Logo.tsx)             | `<Emblem>` + `<LogoLockup>` (light/dark tone)               |
| [components/PageHero.tsx](../components/PageHero.tsx)     | Navy page banner used by every inner page                   |
| [components/ProgramLayout.tsx](../components/ProgramLayout.tsx) | Template: hero + program tabs + who/what/features + CTA aside |
| [components/ArticleLayout.tsx](../components/ArticleLayout.tsx) | Article template                                       |
| [components/DonationForm.tsx](../components/DonationForm.tsx)   | Stripe embedded checkout (gated on two env vars)       |
| [components/EmailCopy.tsx](../components/EmailCopy.tsx)         | Copy-to-clipboard email widget                        |

### 1.4 Supabase schema — status

- The schema at [supabase/schema.sql](../supabase/schema.sql) defines
  `users / memberships / training_courses / user_course_progress / awards /
  contact_submissions` — these are **legacy cleaner-industry tables** and are
  **not referenced by any current page**. The project `rynxevsdruxautbigfbx`
  is retained per owner decision (2026-12-02) but is dormant.
- Dozens of `supabase/fix-*.sql` and `supabase/diagnose-*.sql` files are
  diagnostic residue and should be archived.
- **New schema will be greenfield** (see §7). Legacy tables will not be reused.

### 1.5 Donation backend — status

- [donation-backend/](../donation-backend/) — three Node-22 Lambdas
  (`checkout.mjs`, `webhook.mjs`, `session.mjs`) + DynamoDB
  `bsusa-donations-test` + HTTP API Gateway `dw1ngy61k5.execute-api.us-east-1`.
- Stack defined in
  [infra/cloudformation/stripe-backend.yaml](../infra/cloudformation/stripe-backend.yaml).
- CORS pinned to `https://www.bsusa.org`. Idempotent webhook with 30-day event TTL.
- **Test mode only**. Live is gated on FDACS CH# + explicit owner approval.
- Status: **KEEP, no changes required for PR 1–4.**

### 1.6 Hosting / deployment

- **S3 bucket** (prod): `tca-website-20250813-145945` (name not rebranded).
- **CloudFront**: `E24E5JEHIDPSWQ`, OAC origin, viewer-request CF Function
  `bsusa-rewrite-index` handles trailing-slash → `/index.html`.
- **GitHub Actions**: [.github/workflows/deploy.yml](../.github/workflows/deploy.yml) —
  push to `master` → `npm run build` → `aws s3 sync out/ --delete` → CF
  invalidation. Uses static access keys (OIDC migration planned, not done).
- **Secrets wired** in GH Actions:
  `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `S3_BUCKET_NAME`,
  `CLOUDFRONT_DISTRIBUTION_ID`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`,
  `NEXT_PUBLIC_DONATION_API_URL`.
- **No staging environment.** Staging stacks are prepared in
  [infra/cloudformation/static-site.yaml](../infra/cloudformation/static-site.yaml)
  but not yet deployed. Any new interactive feature should ship behind an env
  flag so staging can be exercised against a non-prod bucket before cutover.

### 1.7 Analytics / GTM

- **GTM container**: `GTM-KRPBP963`, loaded unconditionally in
  [pages/_document.tsx](../pages/_document.tsx).
- **Existing events** (via [lib/analytics.ts](../lib/analytics.ts)):
  `donation_checkout_initiated`, `donation_completed`,
  `participant_registered` (defined but not wired yet),
  `volunteer_application_submitted`, `partner_inquiry_submitted`.
- **No GA4 or Google Ads conversion mapping** inspected — those live in the
  GTM workspace, not the repo.
- The dataLayer schema already explicitly forbids PII (see comment in
  [lib/analytics.ts](../lib/analytics.ts) lines 1–7). The intake wizard must
  conform.

### 1.8 Brand & visual identity

- **Palette** ([tailwind.config.js](../tailwind.config.js)):
  navy `#0C2748`, navy-dark `#061831`, navy-light `#1E3F6B`, red `#BF2034`,
  red-dark `#991827`, accent `#FFB21C` (+ `-dark` `#D9930B`, `-tint` `#FFF4D6`,
  `-onnavy` `#FFC84F`), mist `#F5F7FA`, line `#E2E8F0`, ink `#0C2748`,
  slate/muted `#526174`, on-navy `#C9D4E5`.
- **Font**: Manrope (400/500/600/700/800), loaded from Google Fonts in
  [styles/globals.css](../styles/globals.css).
- **Logo assets** in [public/](../public/):
  `bsusa-logo-color.svg`, `bsusa-logo-white.svg`, `bsusa-logo-black.svg`,
  `bsusa-icon-color.svg`, `bsusa-icon-white.svg`, `bsusa-icon-black.svg`,
  `bsusa-logo-color.png`, `bsusa-icon-color.png`, `bsusa-profile-photo.svg`.
- **Hero art**: `hero-background.svg`, `hero-flag.svg`, `hero-waves.svg`,
  `patriotic-bg.svg`.
- **Stale assets to delete**: six `award-*.svg` files — they contain base64
  PNG blobs with old-brand text and are not referenced by any page.
- **Button components** (from [styles/globals.css](../styles/globals.css)):
  `.btn-primary` (red), `.btn-navy`, `.btn-outline`, `.btn-outline-light`,
  `.btn-danger`. All pill-shaped, uppercase, Manrope 800.

### 1.9 Internationalization

- **Not implemented.** All strings are hardcoded English TSX.
- Next.js i18n routing is **not** configured; the static-export mode supports
  it but it needs explicit setup in `next.config.js`.
- No translation files, no language switcher, no `lang=` attr changes.
- PR 2+ should externalize new strings from the start (see §12).

### 1.10 Screenshots — current state

Baseline captures exist under
[.screenshots/after/](../.screenshots/after/) (desktop 1920/1440/1280/1024,
tablet 768, mobile 390) for `home`, `about`, `donate`, `program-career`.
The `before/` folder preserves the pre-redesign snapshot.

Representative shots:

- Desktop home (1920): [.screenshots/after/home_desktop-1920.png](../.screenshots/after/home_desktop-1920.png)
- Mobile home (390):  [.screenshots/after/home_mobile-390.png](../.screenshots/after/home_mobile-390.png)
- Donate desktop:     [.screenshots/after/donate_desktop-1440.png](../.screenshots/after/donate_desktop-1440.png)
- Program (career):   [.screenshots/after/program-career_desktop-1440.png](../.screenshots/after/program-career_desktop-1440.png)
- About desktop:      [.screenshots/after/about_desktop-1440.png](../.screenshots/after/about_desktop-1440.png)

A fresh capture run against the live production site (not localhost) can be
re-run with `node scripts/screenshot.js https://www.bsusa.org .screenshots/prod-2026-12-09`
before PR 1 kicks off; existing captures are sufficient for this audit.

---

## 2. Classification of existing pages/components

Legend: **KEEP** (no change) · **EXTEND** (build on top) · **REFACTOR**
(same purpose, revised content/structure) · **REPLACE** (same URL, different
implementation) · **DEPRECATE** (delete or 301).

### 2.1 Routes

| Route                                           | Decision   | Rationale |
|-------------------------------------------------|------------|-----------|
| `/`                                             | **REFACTOR** | New §5 homepage (two-track cards + personalized-assessment CTA + volunteer/partner/donation CTAs). Preserve hero visual language. |
| `/about/`                                       | **KEEP**   | Officers + registration + non-discrimination are mandatory and current. |
| `/articles/` + 4 article pages                  | **KEEP**   | Ad-Grants landing surface; valuable SEO. |
| `/programs/` (index)                            | **ADD**    | Does not exist. Add as combined program directory per spec §4. |
| `/programs/newcomer-orientation/`               | **REPLACE** → `/programs/life-in-america/` | "Newcomer Orientation" is adjacent to "Life in America" but the spec uses the new name. 301 old → new. |
| `/programs/career-pathways/`                    | **REPLACE** → `/programs/career/` | Rename per spec §4. 301 old → new. |
| `/programs/hands-on-trade-training/`            | **DEPRECATE** → `/programs/career/` | Trade training folds into Career Development. 301 old → new. |
| `/programs/small-business-support/`             | **REPLACE** → `/programs/start-business/` | Rename. 301 old → new. |
| `/programs/english/`                            | **ADD**    | New program per spec §3A. |
| `/programs/emotional-support/`                  | **ADD**    | New program per spec §3A. |
| `/programs/buy-business/`                       | **ADD**    | New program per spec §3B. |
| `/apply/`                                       | **ADD**    | Unified intake wizard (§6). Accepts `?program=` preselect. |
| `/volunteer/`                                   | **ADD**    | Standalone volunteer application. Anchor fragment on `/ways-to-help` remains for back-compat. |
| `/partners/`                                    | **ADD**    | Professional/organizational partnerships page. |
| `/ways-to-help/`                                | **REFACTOR** | Becomes a short overview page linking to `/donate/`, `/volunteer/`, `/partners/`. Keeps anchor targets to avoid link rot. |
| `/donate/` + success + cancel                   | **KEEP**   | No functional change. Donation stack is untouched by this expansion. |
| `/contact/`                                     | **KEEP**   | Mailto form stays as the generic contact path. Program-specific inquiries go through `/apply/`. |
| `/privacy/`                                     | **EXTEND** | Add disclosures covering: participant intake, assessment data, referrals, role-scoped access. |
| `/terms/`                                       | **EXTEND** | Add program participation terms + consent language. |

**Legacy routes to serve as 301s** (CloudFront Function `bsusa-rewrite-index`
can be extended, or we add a small `_redirects` logic via CloudFront rules):

- `/programs/newcomer-orientation/`     → `/programs/life-in-america/`
- `/programs/career-pathways/`          → `/programs/career/`
- `/programs/small-business-support/`   → `/programs/start-business/`
- `/programs/hands-on-trade-training/`  → `/programs/career/` (preserves Ad-Grants inbound links)

### 2.2 Components

| Component                 | Decision   | Rationale |
|---------------------------|------------|-----------|
| `Header.tsx`              | **REFACTOR** | New nav IA (§5) — Programs dropdown gains two groups (Personal Integration / Economic Development) + an `Apply` primary CTA alongside Donate. |
| `Footer.tsx`              | **EXTEND** | Add program links for the 2 new programs; keep EIN/FDACS/non-discrim blocks verbatim. |
| `Layout.tsx`              | **KEEP**   | Thin shell — no changes. |
| `Logo.tsx`                | **KEEP**   | Brand lock. |
| `PageHero.tsx`            | **KEEP**   | Reused for every new inner page. |
| `ProgramLayout.tsx`       | **EXTEND** | Add an optional "Start your application" CTA that links to `/apply/?program=<slug>`. Replace hardcoded 4-item tab with configurable program list to handle 6 programs. |
| `ArticleLayout.tsx`       | **KEEP**   | Unchanged. |
| `DonationForm.tsx`        | **KEEP**   | Unchanged. |
| `EmailCopy.tsx`           | **KEEP**   | Unchanged. |
| (new) `ApplyWizard.tsx`   | **ADD**    | Multistep intake orchestrator (§6). |
| (new) `WizardStep.tsx` + conditional assessment components | **ADD** | Per-program assessment modules (§6.4). |
| (new) `admin/*` pages + components | **ADD** | Dashboard (PR 4). |

### 2.3 Legacy SQL files (`supabase/*.sql`)

**DEPRECATE** all of them — move under `supabase/legacy-tca-schema/` (or
delete). Not referenced by any built code since PR #1 (2026-12-02). Replace
with a single authoritative migration tree (§7.5).

### 2.4 Root-level utility scripts

| File                                                                             | Decision   | Reason |
|----------------------------------------------------------------------------------|------------|--------|
| `aws-deploy.sh`, `aws-deploy.ps1`, `deploy-s3.ps1`, `deploy.bat`                 | **DEPRECATE** | Superseded by GH Actions. Keep one PowerShell helper for local deploys if needed. |
| `check-and-complete.ps1`, `fix-aws-setup.ps1`, `fix-iam-permissions.ps1`, `fix-s3-permissions.ps1` | **DEPRECATE** | One-off bootstraps; the IAM state they create is already live. |
| `update-membership-schema.sql`, `fix-*.sql`, `diagnose-*.sql`                    | **DEPRECATE** | Legacy. |
| `scripts/screenshot.js`                                                           | **KEEP**   | Useful for PR 1 verification. |
| `scripts/cf-rewrite-function.js`                                                  | **KEEP**   | Live CloudFront Function source. |
| `pire5733Z!` (root-level dump)                                                   | **DEPRECATE** | Captured `git config --list`; gitignore + delete + check contents are not sensitive. |
| `bsusa-redesign.patch`                                                            | **DEPRECATE** | Archive outside repo. |
| `strikingly_integration_task.md`                                                  | **DEPRECATE** | Obsolete planning note. |
| `BUSINESS-FEATURES*.md`, `README-businesses-table.md`                             | **DEPRECATE** | Documentation for the old cleaner-industry feature set. |

---

## 3. Proposed sitemap

```
/                             Homepage (Build Your Future in America)
├── /about/                   Mission, officers, registration, non-discrim
├── /programs/                Programs index (two tracks)
│   ├── /programs/english/              [NEW]
│   ├── /programs/emotional-support/    [NEW]
│   ├── /programs/life-in-america/      (renamed from newcomer-orientation)
│   ├── /programs/career/               (renamed from career-pathways, absorbs trade-training)
│   ├── /programs/start-business/       (renamed from small-business-support)
│   └── /programs/buy-business/         [NEW]
├── /apply/                   Unified intake wizard (accepts ?program=)
├── /volunteer/               Standalone volunteer application
├── /partners/                Professional/organizational partnerships
├── /ways-to-help/            Overview; anchors for back-compat
├── /donate/                  Stripe form (unchanged)
│   ├── /donate/success/
│   └── /donate/cancel/
├── /articles/                Article index
│   └── /articles/<slug>/     (4 existing + new per program as content lands)
├── /contact/                 Generic mailto form
├── /privacy/                 Expanded for intake, assessments, referrals
├── /terms/                   Expanded with participation terms
└── /admin/                   [NEW, auth-gated]  — PR 4
    ├── /admin/participants/
    ├── /admin/participants/[id]/
    ├── /admin/volunteers/
    ├── /admin/partners/
    ├── /admin/programs/
    └── /admin/referrals/
```

**Backwards compatibility — all four legacy program URLs are 301 redirected** to
their new homes (see §2.1 table). Mandatory to preserve Google Ad-Grants
quality score.

---

## 4. Homepage & navigation wireframes

### 4.1 Homepage (ASCII sketch)

```
┌──────────────────────────────────────────────────────────────────────────┐
│  [LogoLockup]    Home  About  Programs▼  Articles  Volunteer  Partners   │
│                                              [Apply] [Donate]            │
└──────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────────────┐
│  HERO (existing patriotic bg, navy text on left)                         │
│                                                                          │
│  ADULT EDUCATION FOR NEWCOMERS                                           │
│  Build Your Future in America                                            │
│                                                                          │
│  From your first steps in the United States to professional success      │
│  and business ownership, Better Start USA helps you find your path       │
│  forward.                                                                │
│                                                                          │
│  [Find My Path]  [Explore Programs]                                      │
└──────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────────────┐
│  MISSION STRIP (navy text, red eyebrow)                                  │
│  Our mission | We provide adult education to immigrants and refugees ... │
└──────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────────────┐
│  PERSONAL INTEGRATION  (bg-mist)                                         │
│  "Everything you need for your first chapter in America."                │
│  ┌───────────┐  ┌───────────┐  ┌───────────┐                             │
│  │ English   │  │ Emotional │  │ Life in   │                             │
│  │ Language  │  │ Well-being│  │ America   │                             │
│  │ Learning  │  │           │  │           │                             │
│  │           │  │           │  │           │                             │
│  │ [Learn →] │  │ [Learn →] │  │ [Learn →] │                             │
│  └───────────┘  └───────────┘  └───────────┘                             │
└──────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────────────┐
│  ECONOMIC DEVELOPMENT  (bg-white)                                        │
│  "When you're ready to build something that lasts."                      │
│  ┌───────────┐  ┌───────────┐  ┌───────────┐                             │
│  │ Career    │  │ Start a   │  │ Buy a     │                             │
│  │ Developm. │  │ Business  │  │ Business  │                             │
│  │ [Learn →] │  │ [Learn →] │  │ [Learn →] │                             │
│  └───────────┘  └───────────┘  └───────────┘                             │
└──────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────────────┐
│  HOW IT WORKS (3-step strip)                                             │
│  1. Tell us what you need   2. Short assessment   3. Meet a mentor       │
└──────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────────────┐
│  ASSESSMENT CTA — accent-tint card                                       │
│  "Not sure where to start? Answer a few questions."                      │
│  [Find My Path →] (→ /apply/)                                            │
└──────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────────────┐
│  VOLUNTEER & PARTNER STRIP (2-up)                                        │
│  "Help build the pathway."  [Volunteer] [Partner]                        │
└──────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────────────┐
│  MISSION / IMPACT / DONATE CTA (keep existing accent-tint block)         │
│  [Donate]                                                                │
└──────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────────────┐
│  FOOTER (keep verbatim — EIN, FDACS, non-discrim, explore links)         │
└──────────────────────────────────────────────────────────────────────────┘
```

### 4.2 Navigation IA

Primary header (desktop):

```
[Logo]    Home   About   Programs ▼   Articles   Volunteer   Partners   [Apply]  [Donate]
                         │
                         ├─ Personal Integration
                         │   • English Language Learning
                         │   • Emotional Well-being
                         │   • Life in America
                         │
                         ├─ Economic Development
                         │   • Career Development
                         │   • Start a Business
                         │   • Buy a Business
                         │
                         └─ All programs →
```

Mobile: identical items, programs expand under a labelled group heading
("Personal Integration", "Economic Development") — same pattern as the current
accordion.

### 4.3 Program page template (minimal change)

Each new program page reuses [components/ProgramLayout.tsx](../components/ProgramLayout.tsx)
with a new **"Start your application"** button linking to `/apply/?program=<slug>`.
The existing "Step X of 4" eyebrow becomes a **program category label**
("Personal Integration · English Language Learning") because step ordering
no longer applies across two tracks.

---

## 5. Unified participant intake — architecture

### 5.1 Wizard flow

```
Step 1  Support needs          multi-select checklist (9 options + "Not sure yet")
Step 2  Profile                name / email / phone? / country / state / city /
                               preferred contact / preferred language /
                               English proficiency
Step 3  Primary objective      single-select from Step 1 selections
                               (skipped if only one program chosen)
Step 4  Conditional assessment short module for primary program only
                               secondary programs → "complete later" prompt
Step 5  Review & submit        summary + consent checkboxes + submit
```

### 5.2 Routing

- Shared route `/apply/` serves all programs.
- Query param `?program=<slug>` preselects that program as the primary
  objective and auto-loads its assessment module in Step 4.
- Direct links from each program page carry the slug:
  `/apply/?program=buy-business`.
- Participants can still select additional programs on Step 1 regardless of
  the preselect — preselect never restricts choice.

### 5.3 State management

- Client-side only until Step 5 submit — no partial-save backend write.
- `sessionStorage` persistence keyed to a generated draft id so a refresh
  doesn't lose progress. Draft is cleared on successful submit.
- **No participant record is created until Step 5 submit.** This is a
  deliberate privacy choice — abandoned wizards leave no PII at rest.

### 5.4 Submit

- Single `POST /participants` to a new Lambda (reuses the donation-backend
  pattern: Node 22, API Gateway HTTP API, DynamoDB or Supabase Postgres as
  backing store — see §7.5 for the recommendation).
- Server-side validation: schema check, email format, rate-limit per IP,
  reCAPTCHA v3 or Cloudflare Turnstile (free). Owner choice; recommendation
  **Turnstile** (no SLA cost, simpler consent story).
- On success: create one `participants` row + one `participant_programs` row
  per selected program + one `program_assessments` row for the primary
  program + N `participant_consents` rows for each consent checkbox.

### 5.5 Consent surface

Three separate, un-prechecked checkboxes at Step 5:

1. **Required** — "I agree to BSUSA's privacy policy and terms of service."
2. **Required** — "I consent to BSUSA contacting me about this application
   using the contact method I selected."
3. **Optional** — "I give specific consent to be referred to an independent
   professional (immigration attorney, mental-health provider, business
   broker, financial advisor) relevant to my needs. Every referral will be
   described to me before it happens."

Checkbox 3 is scoped per referral in the admin flow — initial consent is
category-level only.

### 5.6 Field-level privacy guardrails

Never collect in general intake:
- Passport numbers, visa numbers, SSN, DOB
- Immigration status beyond self-reported work authorization (optional)
- Credit scores or financial account identifiers
- Clinical history, diagnoses, trauma descriptions
- $ figures for personal net worth / liquid assets (except the explicit
  acquisition-budget bracket for Buy-a-Business, which is **optional** and
  bracketed, not a precise number)

### 5.7 Analytics events (non-PII only)

Added to [lib/analytics.ts](../lib/analytics.ts):

- `program_view`                  — `{ program_slug }`
- `assessment_started`            — `{ program_slug }`  (fires on Step 4 render)
- `assessment_step_completed`     — `{ program_slug, step_index }`
- `assessment_submitted`          — `{ program_slugs: string[], primary: string }`
- `volunteer_application_started` — (fires on volunteer page view)
- `volunteer_application_submitted`
- `donation_started`              — already present as `donation_checkout_initiated`
- `donation_completed`            — already present

**Never** sent: email, name, phone, country, assessment answers. Program slugs
are considered non-sensitive.

---

## 6. Program-specific assessment modules

Each module is a small set of questions appearing only after the
participant's primary program is set. All modules follow the privacy rules
in §5.6.

| Program              | Questions (abbreviated — full spec in §7 of the brief)                                                          | Sensitivity notes |
|----------------------|-----------------------------------------------------------------------------------------------------------------|-------------------|
| English              | proficiency, format, goals (everyday/professional), conversation/pronunciation, availability, instruction lang | None special |
| Emotional Well-being | preferred lang, support category (peer / information / individual-vs-group), availability, request professional referral? | **Separate confidential intake** for referral — not persisted alongside other program answers. Crisis-resource banner. Clear distinction between peer support and licensed clinical services. |
| Life in America      | interest checklist (banking, housing, immigration/legal, transport, community, education)                       | None special |
| Career               | education, prior experience, employment situation, desired profession, work auth (optional), resume/interview/training needs, availability | Work auth remains **optional**; no immigration guidance in this surface |
| Start a Business     | prior biz experience, industry, idea description, startup capital range, involvement, location, timeline, mentorship, E-2 interest? | E-2 flag opens an *educational* branch; never promises visa outcomes |
| Buy a Business       | **separate** acquisition budget + liquid capital bracket, financing need, prior ownership, industry, geography, desired income, hours, involvement, timeline, immigration objectives, E-2 interest? | Budget bracket is optional; ownership model is a **separate** question (§8 of brief) |

**E-2 educational branch** (shown only when Start-a-Business or
Buy-a-Business participant opts in):

> "Some people acquire or start a business in the United States as part of an
> E-2 investor visa pathway. **This is an educational resource — we do not
> determine eligibility or provide legal advice.** Please consult an
> independent immigration attorney about your individual situation."

Questions: citizenship country, current residence, start vs acquire pref,
investment capital bracket, involvement, timeline, "have you already consulted
an immigration attorney?". Nothing in the UI uses the "$100,000" figure as a
threshold.

---

## 7. Database design

### 7.1 Platform choice

**Recommendation: Supabase (Postgres + RLS + Auth)** — keeps the free-tier
footprint that already exists on `rynxevsdruxautbigfbx`, gives us RLS for
role scoping without writing authorization middleware from scratch, has
built-in email/OTP auth for admin + volunteer + partner logins.

Rejected alternatives:
- **DynamoDB**: good for donation events (append-only, high-QPS), bad for
  the relational queries the admin dashboard needs (filter by 3 fields,
  join to programs, order by date).
- **New Postgres hosted on AWS (RDS)**: ~$15/mo minimum, no RLS primitive,
  would create a second auth system.

**Cost impact**: $0 incremental. Supabase free tier handles the launch
volume (expected <1k participants/yr). Pro ($25/mo) triggers only if we
exceed free limits or need point-in-time recovery — not required for PR 1–4.

### 7.2 Logical entities

```
participants ────────┐
                     │
                     ├─< participant_programs >── programs
                     │
                     ├─< program_assessments ──── programs
                     │
                     ├─< participant_consents
                     │
                     ├─< participant_referrals >─ professional_partners
                     │
                     └─< participant_activity

volunteers
professional_partners ─< partner_roles >── programs
program_availability ── programs
admin_users (= Supabase auth.users with role claim)
```

### 7.3 Table sketch (DDL in PR 2 — not applied in PR 0)

```sql
-- participants
id uuid pk default gen_random_uuid()
created_at timestamptz default now()
updated_at timestamptz default now()
first_name text not null
last_name text not null
email citext not null
email_verified_at timestamptz
phone text
country text not null
state text
city text
preferred_language text not null         -- en | ru | es | ...
preferred_contact_method text not null   -- email | phone | text
english_proficiency text                 -- none | basic | intermediate | advanced | native
status text not null default 'new'       -- new | assessment_pending | under_review | accepted | waitlisted | referred | active | completed | inactive
primary_program_id uuid references programs(id)
source text                              -- which program page / campaign
notes text                               -- staff notes, not participant-authored
-- INDEXED: email (unique with email_verified_at = not null), status, primary_program_id, country
-- NEVER stored: SSN, DOB, passport, visa, financial account IDs

-- programs  (static seed table)
id uuid pk
slug text unique not null                -- 'english', 'emotional-support', ...
category text not null                   -- 'personal_integration' | 'economic_development'
name text not null                       -- display name
display_order integer

-- participant_programs  (one row per program the participant selected)
id uuid pk
participant_id uuid references participants(id) on delete cascade
program_id uuid references programs(id)
is_primary boolean not null default false
enrollment_status text not null default 'applied'  -- applied | assessing | accepted | waitlisted | referred | active | completed | withdrawn
applied_at timestamptz default now()
updated_at timestamptz default now()
unique (participant_id, program_id)

-- program_assessments  (one row per program per participant)
id uuid pk
participant_id uuid references participants(id) on delete cascade
program_id uuid references programs(id)
answers jsonb not null                   -- schema-validated per program
completed_at timestamptz default now()
unique (participant_id, program_id)
-- answers never surfaces to dataLayer; admin-only read via RLS

-- participant_consents
id uuid pk
participant_id uuid references participants(id) on delete cascade
consent_type text not null               -- 'privacy_policy' | 'contact' | 'referral_general' | 'referral_broker' | 'referral_legal' | 'referral_mental_health' | ...
consent_version text not null            -- e.g. "privacy@2026-12-03"
given boolean not null
given_at timestamptz default now()
ip_hash text                             -- salted hash, not raw IP
user_agent text

-- participant_referrals
id uuid pk
participant_id uuid references participants(id) on delete cascade
partner_id uuid references professional_partners(id)
referral_type text not null              -- 'immigration_attorney' | 'mental_health' | 'business_broker' | 'financial_advisor' | 'training_provider' | 'employer' | 'other'
status text not null default 'proposed'  -- proposed | consented | sent | acknowledged | declined | completed
proposed_at timestamptz default now()
consent_id uuid references participant_consents(id)   -- the specific consent that authorized this referral
shared_fields jsonb                       -- which fields were sent (allowlist)
staff_user_id uuid                        -- who created the referral
-- NEVER auto-sent; requires admin action AND matching consent row

-- participant_activity  (append-only audit log)
id uuid pk
participant_id uuid references participants(id) on delete cascade
actor_user_id uuid                        -- null for system events
action text not null                      -- 'created' | 'assessment_submitted' | 'status_changed' | 'referral_proposed' | 'referral_consented' | 'referral_sent' | 'note_added' | ...
payload jsonb
created_at timestamptz default now()

-- volunteers
id uuid pk
created_at timestamptz default now()
first_name text, last_name text, email citext not null unique
phone text
role_interests text[]                     -- 'mentor' | 'english_instructor' | 'peer_support' | 'business_mentor' | 'career_advisor' | 'trade_trainer' | ...
languages text[]
availability text
background text                           -- freeform; no background-check data stored
status text not null default 'new'        -- new | screening | approved | active | paused | declined

-- professional_partners
id uuid pk
organization_name text, contact_name text, contact_email citext not null unique
partner_type text not null                -- 'immigration_attorney' | 'mental_health' | 'business_broker' | 'financial_advisor' | ...
state text                                -- for geographic matching
jurisdiction text                         -- licensing jurisdiction
status text not null default 'new'        -- new | under_review | approved | paused | revoked
coi_disclosure_version text               -- which conflict-of-interest disclosure they signed
coi_disclosure_at timestamptz

-- partner_roles  (which programs a partner is authorized to receive referrals for)
id uuid pk
partner_id uuid references professional_partners(id) on delete cascade
program_id uuid references programs(id)

-- program_availability
id uuid pk
program_id uuid references programs(id) unique
status text not null default 'accepting'  -- active | limited | accepting | waitlist | coming_soon
updated_at timestamptz default now()
note text                                  -- public message if non-active

-- staff roles (stored on Supabase auth.users via a role claim or a joined table)
-- Roles: foundation_admin | program_coordinator | career_mentor | english_instructor
--        | peer_support_coord | business_mentor | business_broker | legal_professional
--        | mental_health_professional
```

### 7.4 RLS sketch

| Role                         | participants              | program_assessments                      | participant_referrals     | participant_activity      |
|------------------------------|---------------------------|------------------------------------------|---------------------------|---------------------------|
| foundation_admin             | all                       | all                                      | all                       | all                       |
| program_coordinator          | all                       | all                                      | all                       | all                       |
| career_mentor                | only assigned, Career     | only Career assessments for assigned     | only Career referrals     | only own-created          |
| english_instructor           | only assigned, English    | only English assessments for assigned    | only English referrals    | only own-created          |
| peer_support_coord           | only assigned, EW         | only EW; no diagnoses stored anyway      | only mental-health refs   | only own-created          |
| business_mentor              | only assigned, SB/BB      | only SB/BB for assigned                  | only SB/BB referrals      | only own-created          |
| business_broker **(partner)**| **only participants who have a consented referral TO this specific broker** | **none** | own referrals only | own referrals only |
| legal_professional (partner) | same scoping as broker    | none                                     | own referrals only        | own referrals only        |
| mental_health_pro (partner)  | same scoping as broker    | none                                     | own referrals only        | own referrals only        |

**Critical**: brokers and other partners NEVER get unrestricted participant
reads. Access is gated on a consented referral row linking participant to
partner. Removing consent revokes read access on next session.

### 7.5 Migration plan

- PR 2 introduces a new `supabase/migrations/` tree using numbered SQL files
  (`001_programs_seed.sql`, `002_participants.sql`, ...).
- The existing `supabase/*.sql` legacy files move to
  `supabase/legacy-tca-schema/` and are no longer applied.
- The legacy `users / memberships / awards / training_courses` tables stay in
  the Supabase project but are untouched (owner decision 2026-12-02, not
  deleted).

---

## 8. Admin dashboard scope (PR 4)

Minimum viable surface — all behind Supabase auth + role check:

- `/admin/participants/` — list with filters (program, primary objective,
  language, state, status, date range, assessment completion, assigned
  volunteer, referral status). Sortable columns. Pagination.
- `/admin/participants/[id]/` — single-record view with tabs:
  Profile · Programs · Assessments · Referrals · Activity · Notes.
- `/admin/volunteers/` — list + detail + status transitions.
- `/admin/partners/` — list + detail + COI disclosure tracking + authorized
  program scope management.
- `/admin/programs/` — set availability status + public note (feeds
  `program_availability`).
- `/admin/referrals/` — pending-consent queue, in-flight, completed.
- `/admin/audit/` — read-only activity log (foundation_admin only).

Business-program-specific filters (visible only when filtering within
Start-a-Business or Buy-a-Business):
investment capital bracket, acquisition budget bracket, ownership model
preference, industry, financing requirement, timeline, E-2 interest flag.

**Suggested per-record status values** already baked into the schema in §7.3.

---

## 9. Security & privacy assessment

### 9.1 Application layer

| Control                                        | Status today | Plan |
|------------------------------------------------|--------------|------|
| HTTPS only                                     | Yes (CF)     | — |
| HSTS, CSP, X-Frame-Options                     | Partial      | Add via CloudFront response-headers policy in PR 1. |
| Server-side form validation                    | N/A (mailto) | New Lambda `/participants` validates all fields (PR 2). |
| Rate limiting (per IP)                         | None         | API Gateway throttling + Turnstile on wizard submit. |
| Spam protection                                | None         | Cloudflare Turnstile (free). |
| CSRF                                           | N/A (static) | Not needed — no cookie auth on public routes; admin uses Supabase JWT in Authorization header. |
| Input size caps                                | N/A          | Enforce in Lambda: name 80, email 254, text fields ≤2k. |
| Output encoding                                | React default| — |
| Secret storage                                 | SSM          | Keep SSM SecureString pattern (matches donation backend). |
| Supabase RLS                                   | Legacy tables only | New tables launch RLS-enforced from day one (§7.4). |

### 9.2 Data layer

- **PII at rest**: encrypted by Supabase (Postgres TDE on the managed tier).
  No additional field-level encryption needed for v1.
- **IP addresses**: never logged raw; stored as salted SHA-256 hash on
  consent records for audit.
- **Email verification**: start without verification for v1 (user convenience).
  Add magic-link verification in a follow-up if we need to run a participant
  portal.
- **Returning participants**: **no email-lookup reconciliation** on the
  public site (spec §10). Returning participants either (a) submit again and
  staff merge in admin, or (b) use a magic-link authenticated participant
  portal (out of scope for PR 1–6).
- **Data retention**: 7-year default on `participants` + 3-year on
  `program_assessments` for inactive records, configurable in admin.
  Explicit "delete my record" request → soft-delete + 30-day hard-delete job.
- **Audit log**: append-only `participant_activity` table — never deleted.

### 9.3 Third-party data flow (dataLayer / GA4 / Google Ads)

- **Allowed to leave the browser**: event names, program slugs, Stripe
  session id, campaign slug, amount in USD (donations only).
- **Never allowed**: name, email, phone, country, state, city, assessment
  answers, selected programs *containing* mental-health or immigration
  categories (emit a generic `assessment_submitted` event with no `interests`
  field for sensitive categories).

### 9.4 Mental-health specific guardrails

- **Clinical/crisis disclaimer** on the Emotional Well-being program page,
  the Step 1 wizard option, and the Step 4 EW assessment:
  "BSUSA offers peer support and general information. We do not provide
  clinical mental-health services. If you are in crisis, please call or text
  988 (Suicide & Crisis Lifeline) or text HOME to 741741 (Crisis Text Line).
  If this is an emergency, call 911."
- Emotional Well-being assessment answers are stored in
  `program_assessments` with **column-level** access restricted to roles
  `foundation_admin`, `program_coordinator`, `peer_support_coord` via RLS.
- No sharing with any partner without the dedicated
  `referral_mental_health` consent row.

### 9.5 Immigration / E-2 specific guardrails

- Every E-2 mention includes: "educational resource · not legal advice ·
  consult an independent immigration attorney · no promise of visa outcome".
- No eligibility calculator. No thresholded "you qualify" messages. No
  precise investment minimums stated as mandatory.
- Legal referrals require the dedicated `referral_legal` consent row.

### 9.6 Business acquisition (broker) guardrails

- Acquisition budget and ownership model are **independent** questions. UI
  never auto-maps budget → ownership (the brief's §8 guidance is advisory
  prose only).
- Brokers get **zero default visibility** into the participant database.
  Access is per-referral and consent-gated.
- No commission, no lead-fee, no exclusive referral, no automatic routing.
  All of these are explicitly forbidden by §13 of the brief and reflected in
  the partner_type permission matrix in §7.4.
- Conflict-of-interest disclosure is captured at partner-onboarding time
  (`coi_disclosure_version` + `coi_disclosure_at`).

---

## 10. Program availability & nonprofit messaging

- Every program page reads from `program_availability` at build time (static)
  with a fallback banner for `waitlist` / `coming_soon` statuses.
- **Launch availability recommendation**: mark Emotional Well-being and
  Buy-a-Business as `coming_soon` until the respective partner panels and
  staff coverage exist. Do not advertise active services BSUSA cannot
  currently deliver.
- The Apply wizard shows a "Waitlist" option for `waitlist` programs and
  suppresses the "primary objective" selector for `coming_soon`.

---

## 11. Technical risks & open questions

| # | Risk                                                                                                                | Severity | Mitigation / owner decision needed |
|---|---------------------------------------------------------------------------------------------------------------------|----------|------------------------------------|
| 1 | **Static export vs. authenticated admin dashboard** — Next.js `output: 'export'` can't serve server-rendered admin routes. | High     | Option A: put `/admin/*` in a separate Next.js app (SSR) deployed to Vercel/Lambda. Option B: keep static export but render admin as pure client-side SPA with Supabase JS SDK. **Recommendation: Option B** (no new infra, matches current architecture, Supabase RLS does the authZ). |
| 2 | **Charitable solicitation (FDACS CH#)** pending — gates anything representing solicitation.                         | High     | PR 1–4 are informational/program delivery only. Donations stay in test mode until CH# issued. Cover in PR 5 with FDACS-ready copy. |
| 3 | **Supabase free-tier limits** — 500MB db, 50k monthly active users, 1GB egress.                                     | Medium   | Launch volume ≪ limits. Monitor via dashboard. Upgrade to Pro ($25/mo) only on need; requires owner approval. |
| 4 | **Legal review of E-2, mental-health, broker language** — all three touch regulated domains.                        | Medium   | Copy in PR 1 (programs) and PR 2/3 (wizard) reviewed by nonprofit attorney before production. Flag in PR descriptions. |
| 5 | **Returning participants & duplicate records**                                                                      | Medium   | V1 accepts duplicates; staff merges in admin. Design a magic-link portal in a follow-up (out of scope). |
| 6 | **No staging environment** currently exists.                                                                        | Medium   | PR 1 deploys the staging CloudFormation stack ([infra/cloudformation/static-site.yaml](../infra/cloudformation/static-site.yaml)) and routes PR previews there. |
| 7 | **Translation debt** — all current strings hardcoded.                                                               | Medium   | PR 1 externalizes new homepage/nav strings into a tiny `lib/i18n/en.ts` module; Russian follows in a stub `ru.ts`. Full i18n routing (`/ru/...`) is a follow-up, not in this scope. |
| 8 | **GTM container owned by…?** — the container `GTM-KRPBP963` ships to the client, but admin access must be confirmed. | Low      | Owner confirm GTM workspace access before PR 1 merge. |
| 9 | **Legacy `award-*.svg`, `pire5733Z!`, old `supabase/*.sql`** still in repo.                                         | Low      | Clean up as part of PR 1. |
| 10 | **Existing CloudFront Function `bsusa-rewrite-index`** does trailing-slash rewrite but not redirects.             | Low      | Extend the CF Function in PR 1 to emit 301s for the four renamed program URLs. Tested in staging. |
| 11 | **Supabase project naming** — the legacy project `rynxevsdruxautbigfbx` is kept per owner decision. Reusing it for new schema vs. provisioning a fresh project. | Low | **Recommendation: provision a new project** (`bsusa-participants`) so legacy TCA tables + new schema never share RLS context. Keeps blast radius small. |
| 12 | **Admin login** method                                                                                               | Low      | Supabase magic-link email for staff in PR 4. No passwords stored. |

---

## 12. Scope estimates — PR 1 through PR 6

Estimates in engineering-days (1 engineer, 6 productive hr/day). Does not
include legal/content review time (owner-side).

### PR 1 — Public website (programs + homepage + nav + redirects)

Scope:
- New homepage per §4.1
- Header/Footer IA updates per §4.2
- 2 new program pages (English, Buy a Business)
- Rename 3 existing pages (newcomer → life-in-america, career-pathways → career, small-business-support → start-business)
- 1 absorbed page (hands-on-trade-training → merged copy inside Career page)
- New `/programs/` index page
- Standalone `/volunteer/` + `/partners/` pages (content shells; forms land in PR 2)
- Extend `ProgramLayout` with Apply CTA + configurable tabs
- CloudFront 301 redirects for 4 legacy program URLs
- Clean up legacy SVGs + root scripts
- Staging stack deployment
- Screenshots + visual regression against baseline

**Estimate: 5–7 days**. Dependency: brand/copy review (owner).

### PR 2 — Unified intake wizard

Scope:
- `/apply/` route + `ApplyWizard` component
- Steps 1–3 + 5 (profile, support needs, primary objective, review/submit)
- Consent surface + rate limiting + Turnstile integration
- New Supabase project + migrations for `programs`, `participants`,
  `participant_programs`, `participant_consents`, `participant_activity`
- New Lambda `/participants` (POST) reusing donation-backend's CloudFormation
  pattern (Node 22, SSM secrets, scoped IAM)
- Analytics events (`assessment_started`, `assessment_submitted`, etc.)
- Email relay: on submit, `info@bsusa.org` gets a staff notification via
  SES (template-only, no PII in subject)

**Estimate: 7–10 days**. Dependency: Supabase project provisioned, Turnstile
sitekey.

### PR 3 — Assessment modules (Step 4)

Scope:
- 6 program-specific assessment components (English, EW, Life in America,
  Career, Start, Buy)
- E-2 educational sub-branch for Start + Buy
- `program_assessments` migration
- Schema-validated `answers` payload per program
- Mental-health crisis banner; legal disclaimers on E-2
- Save-and-continue-later UX for secondary programs
- Server-side assessment persistence

**Estimate: 6–8 days**. Dependency: PR 2 merged, legal copy review.

### PR 4 — Administrative management

Scope:
- Supabase auth + role claim provisioning (foundation_admin bootstrap)
- `/admin/*` SPA (client-rendered, no server-rendered routes)
- Participants list + detail
- Volunteers list + detail
- Partners list + detail + COI capture
- Programs availability editor
- Status transitions + activity log viewer
- CSV export (foundation_admin only)
- RLS policies for all new tables (every role from §7.4)

**Estimate: 8–12 days**. Dependency: PR 2 schema in place.

### PR 5 — Professional referrals

Scope:
- `participant_referrals` + `professional_partners` + `partner_roles`
  migrations
- Admin referral queue (`/admin/referrals/`)
- Per-referral consent modal (checkbox-level consent, logged as a new
  `participant_consents` row)
- Field-allowlist for referral payload (never auto-ships assessment answers
  outside the allowlist)
- Partner magic-link invite flow + partner's scoped view
  (`/admin/partners/me/referrals/`)
- Conflict-of-interest disclosure page (one-page agreement partners must
  acknowledge at first login)
- SES email to partner with referral details (participant-approved fields
  only)

**Estimate: 7–10 days**. Dependency: PR 4 merged, FDACS CH# if any referral
involves fundraising (it shouldn't, by design).

### PR 6 — Integrations & reporting

Scope:
- MockCustomer Education linking (per
  [infra/mockcustomer-education-analysis.md](../infra/mockcustomer-education-analysis.md)
  — BSUSA tenant already exists with 600-credit sponsorship): button on
  Career assessment that enrolls the participant in the MockCustomer
  Education app via their API
- Monthly program-participation report (CSV + summary)
- Grant-reporting metrics (participants served, programs delivered, outcomes
  self-reported by participants quarterly)
- Non-sensitive conversion analytics dashboard (GTM/GA4 data pulled into
  admin view)

**Estimate: 5–8 days**. Dependency: MockCustomer Education API docs,
BSUSA-approved metric definitions.

### Total

**PR 1–6: 38–55 engineering-days (~8–11 calendar weeks, 1 engineer)** plus
legal/content review and board approvals between PRs.

---

## 13. Acceptance criteria mapping (brief §19)

| Criterion                                                                   | Verified in |
|-----------------------------------------------------------------------------|-------------|
| Existing donation functionality remains operational                         | PR 1 smoke test |
| Existing approved logo and branding remain unchanged                        | PR 1 visual regression |
| All six program pages are accessible                                        | PR 1 build |
| Every program uses the same participant intake system                       | PR 2 integration |
| Participants can select multiple programs                                   | PR 2 wizard spec |
| Financial questions appear only when relevant                               | PR 3 (Start/Buy only; Career optional) |
| Business budget and ownership preference are independent                    | PR 3 (two separate wizard questions) |
| Sensitive information is protected by role-based access                     | PR 4 RLS audit |
| No unauthorized external data sharing                                       | PR 5 consent + field-allowlist |
| Mobile and desktop layouts verified                                         | PR 1/2/3 screenshots |
| Existing URLs preserved or redirected                                       | PR 1 CF Function |
| No unexpected infrastructure costs                                          | Staying on Supabase free + reusing donation-backend Lambda pattern |
| No production deployment without approval                                   | Each PR gates on owner approval |

---

## 14. What this audit does NOT touch

- **AWS account separation** (Geos → BSUSA): paused per
  [MEMORY.md](../../../Obsidian/Projects/BSUSA.md) 2026-12-02 pivot. Stays
  paused. Expansion ships into the existing Geos AWS until the account
  migration resumes.
- **Stripe live mode**: gated on FDACS CH#. Donations remain in test mode.
- **Any legacy Supabase table (`users/memberships/awards/...`)**: not
  touched, not re-used, not dropped.
- **GitHub repo transfer** to `better-start-usa` org: not required for this
  work.
- **DNS, email, GoDaddy registrar**: unchanged.
- **Existing donation backend CloudFormation stack**: unchanged.

---

## 15. Next step — approval gates

Awaiting owner / board approval on:

1. **Sitemap + URL redirects** (§3) — any URLs to preserve differently?
2. **Homepage copy** (§4.1) — "Build Your Future in America" + "Find My Path"
   approved as final, or revise?
3. **Supabase: new project vs. reuse** (Risk #11).
4. **Admin SPA architecture** (Risk #1) — Option B (client-only admin inside
   current static site) confirmed?
5. **Launch program availability** — which of the 6 programs should ship as
   `active` vs `coming_soon` vs `waitlist`?
6. **Legal review path** — identify counsel for E-2 / mental-health /
   broker copy review before PR 1 merges.
7. **Confirm no PR will auto-deploy to production** — every PR passes
   through staging + explicit owner approval.

On approval, implementation begins with **PR 1 (public website)**. No work
beyond PR 0 has been started.
