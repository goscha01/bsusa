# Phase 1 — Operator verification procedure

> After PR-D2 ships and Google OAuth is configured, the operator runs
> this procedure to prove the acceptance criteria from the 2026-12-18
> amendment §6 ("Operational acceptance"). SwimRight remains in
> `coming_soon` throughout — production activation is a separate,
> explicit decision after this procedure passes.

## Prerequisites (one-time setup, before this procedure)

1. **Google OAuth Client ID** configured per [google-oauth-setup-guide.md](google-oauth-setup-guide.md).
2. **SSM parameters** populated:
   - `/bsusa/admin/prod/google_client_id` — Client ID string
   - `/bsusa/admin/prod/allowlist` — JSON array with your authorized Workspace email
   - `/bsusa/admin/gh_dispatch_token` — fine-grained GitHub PAT scoped to `goscha01/bsusa`, permissions: `contents: write` + `actions: write`. Create at https://github.com/settings/personal-access-tokens/new. Store with:
     ```bash
     aws ssm put-parameter --region us-east-1 \
       --name /bsusa/admin/gh_dispatch_token --type SecureString \
       --tier Standard --value "github_pat_..."
     ```
3. **GitHub Actions secret**: `NEXT_PUBLIC_GOOGLE_CLIENT_ID` set via
   `gh secret set NEXT_PUBLIC_GOOGLE_CLIENT_ID -R goscha01/bsusa -b '<client-id>.apps.googleusercontent.com'`
4. **Trigger one deploy** to bake the Client ID into the frontend bundle:
   `gh workflow run deploy.yml --ref master -f confirm=deploy`

## Procedure

Expected total time: 30–45 minutes.

### Step 1 — Verify admin sign-in

- Open https://www.betterstartusa.org/admin/ in an incognito window.
- Click "Sign in with Google".
- Select your authorized `@betterstartusa.org` Workspace account.
- **Expected**: admin interface loads with your email in the top-right,
  showing the Overview page with 1 opportunity, 1 application, 1
  partner.
- **If failure**: the sign-in panel shows "Not yet configured" →
  Client ID not in GH secret or frontend hasn't rebuilt yet. Confirm
  the secret + re-trigger deploy.

### Step 2 — Create a NEW opportunity from scratch

Proves the operator can independently create an opportunity without
developer assistance.

- Navigate to **Opportunities**.
- Click **"New opportunity"**.
- Fill in:
  - Slug: `activation-test-2026-12`
  - Initial status: `draft`
  - Partner: (pick any — can be SwimRight)
  - Service location: `Internal test — not shown publicly in draft`
  - Max capacity: `1`, Capacity min: `1`, Capacity max: `1`
  - Internal notes: `Operator verification test — delete after Phase-1 acceptance`
- Localized content → **EN tab**:
  - Title: `Activation test — do not share externally`
  - Summary: `Internal test opportunity used during Phase-1 acceptance.`
  - Everything else can be brief.
- Click **"Create opportunity"**.
- **Expected**: redirect to the edit page for the new slug.
- Verify three records exist in DynamoDB:
  ```bash
  aws dynamodb query --region us-east-1 \
    --table-name bsusa-opportunities-prod \
    --key-condition-expression "pk = :pk" \
    --expression-attribute-values '{":pk":{"S":"OPP#activation-test-2026-12"}}' \
    --query 'Items[*].{sk:sk.S,status:status.S,title:title.S}' --output table
  ```
  Should show META, I18N#en, and FORM.

### Step 3 — Publish the test opportunity + rebuild

Proves the automated rebuild-on-publish pipeline works.

- On the edit page, click **"Publish as Open"**.
- Click **"Rebuild site"** (above the status badge).
- **Expected**: green banner "Rebuild triggered. GitHub Actions will
  rebuild + redeploy the static site in ~2 minutes."
- Watch the GH Actions run at https://github.com/goscha01/bsusa/actions
  — a new workflow fires within 10 seconds with
  `repository_dispatch (publish-opportunity)` as the event type.
- Wait ~2 minutes for it to finish.
- Load https://www.betterstartusa.org/opportunities/activation-test-2026-12/
  in a new tab.
- **Expected**: page renders with the title, summary, and the
  application form. Status badge: "Accepting applications".
- Verify the opportunity appears on the public index:
  https://www.betterstartusa.org/opportunities/

### Step 4 — Submit a test application from the public form

Proves the public apply endpoint, SES delivery, and admin visibility
all work — without exposing SwimRight.

- Still on
  https://www.betterstartusa.org/opportunities/activation-test-2026-12/,
  submit the form with your own name and email.
- **Expected**:
  - Success panel with a reference id.
  - Confirmation email arrives at your email within 1 minute.
  - Internal notification arrives at `info@betterstartusa.org` within
    1 minute. Verify the notification contains only the reference id +
    admin link, NOT applicant data.

### Step 5 — Review the application in the admin UI

- Return to https://www.betterstartusa.org/admin/applications
- **Expected**: the test application appears with status `submitted`.
- Click into it. Verify applicant info + consents visible.

### Step 6 — Edit applicant information

Proves operator can edit beneficiary data without AWS CLI.

- On the application detail page, click **"Edit"** in the top-right.
- Change the phone number. Add a reason: `operator verification test`.
- Click **"Save"**.
- **Expected**: toast "Applicant updated (1 field changed)". The
  internal notes section shows a new entry with the diff.

### Step 7 — Exercise the full placement workflow

- Move the test application through:
  - Status → `under_review` (Status transition section)
  - Click **"Confirm placement (reduces capacity)"** (confirmation dialog appears)
  - **Expected**: application status becomes `placement_confirmed`.
    Opportunity `confirmedPlacements` goes 0 → 1.
- Navigate back to the opportunity edit page; verify "Confirmed
  placements: 1 / 1" shown.
- Return to the application; click **"Cancel placement"**.
  **Expected**: capacity restores to 0/1.

### Step 8 — Unpublish + rebuild

- On the opportunity edit page, click **"Unpublish (Draft)"**.
- Click **"Rebuild site"**.
- Wait ~2 minutes.
- Load https://www.betterstartusa.org/opportunities/activation-test-2026-12/
- **Expected**: 404 (the opportunity's HTML has been pruned from S3 by
  `aws s3 sync --delete` on the next build).

### Step 9 — Delete the test application + archive the test opportunity

- Navigate back to the test application. Click **"Delete"** (danger
  zone). Confirm.
- **Expected**: redirect to applications list; the record is gone.
  Capacity counter restored if it was still confirmed (not applicable
  if we cancelled it in Step 7).
- Navigate to the test opportunity edit page.
- Click **"Archive"** → confirmation dialog in the UI.
- Click **"Rebuild site"**.
- **Expected**: opportunity vanishes from the admin list AND from the
  public catalog, and the public URL stays 404.

### Step 10 — Review SwimRight pre-existing family

- Navigate to Applications. Confirm the "[Pre-existing] SwimRight
  family" record still exists with:
  - Status: `referred_to_partner`
  - `preexistingPlacement: true` flag visible
  - `admin-entered by sayapingeorge@gmail.com` badge
- Click into it. Edit the applicant fields to add the real family's
  name + contact info (when the provider confirms acceptance).
- **DO NOT** confirm the placement yet — the family is still in
  referred status pending provider acceptance (amendment §4).

### Acceptance

If steps 1–10 all pass:
- ✓ Operator can independently manage opportunities + applications
  without developer assistance.
- ✓ Full application + referral workflow works end-to-end.
- ✓ SES delivery is observable (real email in real inboxes).
- ✓ Capacity management is correct (inc/dec/restore).
- ✓ Preexisting-placement flag preserves announced capacity for the
  SwimRight family.
- ✓ Publish → rebuild → public URL appears.
- ✓ Unpublish → rebuild → public URL 404s (S3 cleanup works).

**SwimRight activation is then the operator's call.** When ready:

1. Navigate to the SwimRight opportunity edit page.
2. Click "Publish as Open" (or "Publish as Limited" — operator's call
   given the estimated 2–3 slot capacity).
3. Click "Rebuild site" to bake the new status into the public page.
4. Announce externally.

## Rollback

If anything behaves unexpectedly during activation:

1. In the admin UI, revert the SwimRight status to `coming_soon`.
2. Click "Rebuild site" to restore the pre-activation public page.
3. Document the issue in the GitHub repo (`gh issue create`) with the
   scenario + expected vs. actual behavior.
