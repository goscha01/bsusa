# BSUSA simplified expansion — implementation report

**Branch**: staged on `master` (not deployed to production per instruction §8).
**Build**: `npm run build` → 30 static routes, no errors, no warnings except
browserslist (unrelated).
**Typecheck**: `npx tsc --noEmit` → clean.
**Visual verification**: 24 screenshots captured under
[.screenshots/v2/](../.screenshots/v2/) at desktop-1440 and mobile-390 across
all new and modified pages.

---

## 1. What changed

### Programs: 4 → 6 in 2 categories

**New canonical program registry**: [lib/programs.ts](../lib/programs.ts) — single
source of truth for the 6 programs across Header, Footer, `/programs/` index,
and the apply wizard.

| Category | Program | URL |
|----------|---------|-----|
| Personal Integration | English Language Learning | [/programs/english](../pages/programs/english.tsx) *(new)* |
| Personal Integration | Emotional Well-being | [/programs/emotional-support](../pages/programs/emotional-support.tsx) *(new, includes 988 crisis banner)* |
| Personal Integration | Life in America | [/programs/life-in-america](../pages/programs/life-in-america.tsx) *(renamed from `newcomer-orientation`)* |
| Economic Development | Career Development | [/programs/career](../pages/programs/career.tsx) *(renamed from `career-pathways`; absorbed trade-training content per spec §2)* |
| Economic Development | Start a Business | [/programs/start-business](../pages/programs/start-business.tsx) *(renamed from `small-business-support`)* |
| Economic Development | Buy a Business | [/programs/buy-business](../pages/programs/buy-business.tsx) *(new, includes indicative-category table + E-2 educational note)* |

All six pages use the existing [ProgramLayout](../components/ProgramLayout.tsx)
component. The only change to `ProgramLayout` is:
- `step` prop replaced with `category` (eyebrow label)
- new "Apply now" button in the sidebar linking to `/apply/?program=<slug>`
- tab navigation reads from the canonical `lib/programs.ts` registry (6 tabs, not 4)
- hardcoded cross-dependency on `Header.tsx`'s `programs` export removed

### Legacy URL redirects

Four old slugs are now thin [LegacyRedirect](../components/LegacyRedirect.tsx)
stubs (meta-refresh + `router.replace` + `noindex`). Preserves Ad-Grants
inbound traffic:

| Old URL | → New URL |
|---------|-----------|
| `/programs/newcomer-orientation` | `/programs/life-in-america` |
| `/programs/career-pathways` | `/programs/career` |
| `/programs/hands-on-trade-training` | `/programs/career` |
| `/programs/small-business-support` | `/programs/start-business` |

### Homepage

[pages/index.tsx](../pages/index.tsx) — hero copy replaced with
**"Build your future in America"** / **"Find my path"** (per spec §5). Two
category sections (Personal Integration, Economic Development) each with 3
program cards. Three-step "How BSUSA works" strip + accent-tint donation CTA
reused from the current design. Brand visuals, Manrope, navy/red/accent palette
all preserved.

### Navigation

- [Header.tsx](../components/Header.tsx) — Programs dropdown now splits into
  two category columns + "All programs →" link; new primary **Apply** CTA
  next to Donate; new top-level Volunteer and Partners entries. Mobile menu
  mirrors the desktop IA with category headings.
- [Footer.tsx](../components/Footer.tsx) — Explore section split into
  Personal Integration + Economic Development; new Get Involved column with
  Apply / Volunteer / Partners / About / Articles / Contact. FDACS block, EIN,
  non-discrim link preserved verbatim.

### Unified `/apply/` form

[pages/apply/index.tsx](../pages/apply/index.tsx) — single-page, scroll-oriented
form. Sections appear in order:

1. **About you** — name, email, phone, country, state, city, preferred language,
   English proficiency, preferred contact method.
2. **What assistance do you need?** — 6 program checkboxes grouped visually by
   category eyebrow. Multi-select; preselect via `?program=<slug>`.
3. **Conditional sections**, one per selected program:
   - **English Learning** — level / goals / availability.
   - **Emotional Well-being** — support type / preferred language / individual-or-group.
     Prominent 988 crisis banner above the fields. No clinical/medical history asked.
   - **Life in America** — interests checklist + other needs free text.
   - **Career Development** — experience / desired profession / training needs / employment situation.
   - **Start a Business** — capital bracket (per spec: Under $10K / $10K–50K /
     $50K–100K / $100K+) / experience / industry / idea / timeline.
   - **Buy a Business** — **independent** liquid-capital and acquisition-budget
     brackets, industry, ownership experience, **separate** ownership-model
     select (per spec §3 — never auto-inferred from budget), desired income,
     timeline, **optional E-2 toggle**. E-2 branch reveals citizenship /
     residence / attorney-consulted questions with a "no legal advice / no
     guaranteed outcome" disclaimer.
4. **Consent & submit** — two required checkboxes (privacy + contact),
   honeypot field (hidden), size-capped submit.

Preselection UX: a `useEffect` reads `?program=`, auto-checks that card, and
scrolls to the needs section.

### `/volunteer/` and `/partners/`

[pages/volunteer/index.tsx](../pages/volunteer/index.tsx) — contact info,
professional background, languages, program-of-interest checkboxes, availability,
single consent checkbox, honeypot.

[pages/partners/index.tsx](../pages/partners/index.tsx) — organization, contact,
partner type (employer / training / community / legal / mental health / broker /
financial / other), services, proposed cooperation, single consent, honeypot.
Includes a notice at the top: "BSUSA does not pay for referrals and does not
accept commissions on transactions."

Both forms reuse the same `.input-field`, `.btn-primary`, and `sectionCls`
styling as `/apply/`.

### Submissions backend (CloudFormation only — not deployed)

- [submissions-backend/submissions.mjs](../submissions-backend/submissions.mjs)
  — one Lambda handling POST `/apply`, `/volunteer`, `/partner`.
  - **Validation**: required fields, email regex, per-field length caps,
    body size cap (64 KB).
  - **Storage**: single DynamoDB table `bsusa-submissions-<env>` (point-in-time
    recovery on, retain-on-delete).
  - **IP handling**: SHA-256 hashed with `IP_HASH_SALT`, never stored in clear.
  - **Notification**: generic SES email to `info@bsusa.org` ("A new {type}
    submission was received at {time}"); does NOT include personal or
    assessment details — matches spec §6.
- [infra/cloudformation/submissions-backend.yaml](../infra/cloudformation/submissions-backend.yaml)
  — stack: DynamoDB + Lambda + HTTP API Gateway (CORS pinned to
  `https://www.bsusa.org`, throttling 10 req/s steady / 20 burst) + IAM role
  with minimum permissions (`dynamodb:PutItem` on the one table, `ses:SendEmail`).
- [submissions-backend/README.md](../submissions-backend/README.md) — owner
  deploy steps.
- Frontend client: [lib/submissions.ts](../lib/submissions.ts) — gracefully
  falls back to a "preview mode" success panel when
  `NEXT_PUBLIC_SUBMISSIONS_API_URL` is unset, so forms don't break in local
  dev or before the backend is deployed. GH Actions workflow already updated
  to pass the env var through.

### Analytics

[lib/analytics.ts](../lib/analytics.ts) — added `trackApplyStarted` and
`trackApplySubmitted` with program-slug-only payloads. Wired into
[pages/apply/index.tsx](../pages/apply/index.tsx). Per spec §6, no personal
or assessment data reaches dataLayer / GA4.

---

## 2. What was NOT done (confirming scope boundary)

Explicitly out of scope per the simplified brief (§7) — none of these were
started:

- Admin dashboard
- Participant / volunteer / partner portals or authentication
- Complex relational database or RLS matrix
- Automated referral / grant-reporting workflows
- MockCustomer Education integration
- AWS account migration
- Donation backend changes
- Changes to brand, logo, hero, typography, color palette

The legacy `/ways-to-help/` page was left untouched (not linked from nav but
still reachable at the same URL; no inbound-link breakage).

---

## 3. Verification

### Build
```
npm run build   →  30 static routes, no errors
                   (18 previous + 7 new programs/apply/volunteer/partners pages
                    + 5 success states / stubs)
```

### Visual (local `http-server` of the static export)

Captures in [.screenshots/v2/](../.screenshots/v2/):

- Home · Programs index · all 6 program pages · /apply · /apply/?program=buy-business · /volunteer · /partners
- Two viewports: desktop-1440, mobile-390 (12 pages × 2 = 24 PNGs).

**Visual spot-checks confirmed**:
- Hero preserves brand (navy, patriotic flag background, Manrope, logo).
- `?program=<slug>` preselects the checkbox AND auto-renders that program's
  conditional section (verified for `buy-business`).
- Program page tab-nav shows all 6 programs with correct active state.
- 988 crisis banner appears on both the Emotional Well-being program page
  AND inside the Emotional conditional section of `/apply/`.
- Mobile menu groups programs under category eyebrows.

### Browser interaction NOT tested

- Dev server was used; interactive form submission against a real backend was
  NOT exercised. The forms POST to `NEXT_PUBLIC_SUBMISSIONS_API_URL/<type>`
  which is unset in this environment, so they hit the "preview mode" success
  panel instead of the Lambda. Real end-to-end verification happens after
  owner deploys the CloudFormation stack and sets the env var.

---

## 4. Owner actions required before go-live

1. **SES identity**: verify `noreply@bsusa.org` (or whichever `NOTIFY_FROM`
   address you choose) in the AWS SES console. If SES is still in sandbox
   mode, also verify `info@bsusa.org` as a recipient.
2. **Package and deploy** the submissions Lambda:
   ```
   cd submissions-backend && npm ci && npm run package
   aws s3 cp dist.zip s3://<lambda-artifact-bucket>/submissions-backend/latest.zip
   aws cloudformation deploy --stack-name bsusa-submissions-prod \
     --template-file ../infra/cloudformation/submissions-backend.yaml \
     --capabilities CAPABILITY_NAMED_IAM \
     --parameter-overrides EnvName=prod \
       LambdaCodeBucket=<bucket> \
       NotifyTo=info@bsusa.org \
       NotifyFrom="BSUSA Site <noreply@bsusa.org>" \
       IpHashSalt="$(openssl rand -hex 16)"
   ```
3. **Set GitHub secret** `NEXT_PUBLIC_SUBMISSIONS_API_URL` to the stack's
   `ApiEndpoint` output. Push master → form activates.
4. **Review new copy** for the two new program pages (English Language Learning,
   Emotional Well-being), the rewritten Life in America / Career /
   Start a Business pages, and the new Buy a Business page. Legal copy on
   E-2 and the mental-health crisis banner is especially worth a second look.

---

## 5. Time accounting

- Audit + orientation (reading existing code, registry refactor): ~45 min
- 6 program pages + 4 redirect stubs + /programs/ index: ~45 min
- Header, Footer, Homepage refactor: ~30 min
- `/apply/` form (largest piece — 6 conditional sections, E-2 branch): ~90 min
- `/volunteer/` + `/partners/` forms: ~30 min
- Submissions Lambda + CloudFormation + README: ~45 min
- Build, screenshots, this report: ~30 min

**Total: ~5 hours**, at the top end of the target. No blockers; no scope
expansion requested.

---

## 6. File index

**New**:
- [lib/programs.ts](../lib/programs.ts)
- [lib/submissions.ts](../lib/submissions.ts)
- [components/LegacyRedirect.tsx](../components/LegacyRedirect.tsx)
- [pages/programs/index.tsx](../pages/programs/index.tsx)
- [pages/programs/english.tsx](../pages/programs/english.tsx)
- [pages/programs/emotional-support.tsx](../pages/programs/emotional-support.tsx)
- [pages/programs/life-in-america.tsx](../pages/programs/life-in-america.tsx)
- [pages/programs/career.tsx](../pages/programs/career.tsx)
- [pages/programs/start-business.tsx](../pages/programs/start-business.tsx)
- [pages/programs/buy-business.tsx](../pages/programs/buy-business.tsx)
- [pages/apply/index.tsx](../pages/apply/index.tsx)
- [pages/volunteer/index.tsx](../pages/volunteer/index.tsx)
- [pages/partners/index.tsx](../pages/partners/index.tsx)
- [submissions-backend/submissions.mjs](../submissions-backend/submissions.mjs)
- [submissions-backend/package.json](../submissions-backend/package.json)
- [submissions-backend/README.md](../submissions-backend/README.md)
- [infra/cloudformation/submissions-backend.yaml](../infra/cloudformation/submissions-backend.yaml)
- [scripts/screenshot-v2.js](../scripts/screenshot-v2.js)

**Modified**:
- [pages/index.tsx](../pages/index.tsx) — homepage copy + 2-category cards
- [components/Header.tsx](../components/Header.tsx) — nav with grouped Programs dropdown + Apply CTA
- [components/Footer.tsx](../components/Footer.tsx) — explore + get-involved columns
- [components/ProgramLayout.tsx](../components/ProgramLayout.tsx) — category eyebrow + Apply CTA + 6-tab nav from registry
- [lib/analytics.ts](../lib/analytics.ts) — apply_started / apply_submitted events
- [.github/workflows/deploy.yml](../.github/workflows/deploy.yml) — pass through NEXT_PUBLIC_SUBMISSIONS_API_URL

**Replaced with redirect stubs**:
- [pages/programs/newcomer-orientation.tsx](../pages/programs/newcomer-orientation.tsx)
- [pages/programs/career-pathways.tsx](../pages/programs/career-pathways.tsx)
- [pages/programs/hands-on-trade-training.tsx](../pages/programs/hands-on-trade-training.tsx)
- [pages/programs/small-business-support.tsx](../pages/programs/small-business-support.tsx)
