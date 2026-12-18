# Google OAuth client setup — operator guide

> Step-by-step instructions to provision the Google OAuth 2.0 Client ID
> that the BSUSA admin SPA at `/admin` will use for Google Identity
> Services sign-in. Once the client is created and the two SSM parameters
> are populated, the admin API's Lambda authorizer (shipped in PR-B) will
> accept Google-verified ID tokens from BSUSA Google Workspace users
> listed in the SSM allowlist.
>
> **These steps must be performed by an operator with:**
> - Super Admin role on the Better Start USA Workspace at
>   `betterstartusa.org`.
> - IAM permissions to call `ssm:PutParameter` against the BSUSA AWS
>   account (us-east-1).
> - Admin on the GitHub repository `goscha01/bsusa` (to set an Actions
>   secret).
>
> **Not blocking PR-B or PR-C deploy** — the admin API's authorizer
> safely refuses all requests while the SSM allowlist is empty, and the
> public endpoints do not depend on Google OAuth. Complete these steps
> at your leisure before PR-D lands.

## 1. Create a Google Cloud project for BSUSA (if one doesn't exist)

1. Visit https://console.cloud.google.com.
2. Sign in with your `@betterstartusa.org` Workspace account.
3. Top bar → project picker → **New Project**.
4. Name: `Better Start USA` (or similar). Organization:
   `betterstartusa.org` (must be the Workspace org, not "No organization").
5. Click **Create** and wait ~30 seconds for provisioning.
6. Select the new project from the project picker.

> If the Workspace already has a Cloud project (for example from earlier
> Google Workspace administrative setup), reuse it — don't create a
> second one.

## 2. Configure the OAuth consent screen

Google requires an OAuth consent screen before any OAuth client can be
created. We configure it as **Internal** so that only Workspace-domain
accounts can sign in.

1. In the Cloud console, left sidebar → **APIs & Services** →
   **OAuth consent screen**.
2. User Type: **Internal** → **Create**.
3. App information:
   - **App name**: `Better Start USA Admin`
   - **User support email**: `info@betterstartusa.org`
   - **App logo**: optional (upload the BSUSA emblem if desired —
     `public/better-start-usa-logo-color.png` in the repo is 512px and
     meets Google's requirements).
4. App domain (optional but recommended):
   - Application home page: `https://www.betterstartusa.org`
   - Application privacy policy: `https://www.betterstartusa.org/privacy`
   - Application terms of service: `https://www.betterstartusa.org/terms`
5. Authorized domains: add `betterstartusa.org`.
6. Developer contact information: `info@betterstartusa.org`.
7. Click **Save and continue**.
8. Scopes screen → **Save and continue** (we don't need any additional
   scopes beyond the default `openid`, `email`, `profile`).
9. Review summary → **Back to Dashboard**.

Google will display "Publishing status: In production" immediately for
Internal apps. No verification wait time — Internal apps bypass the
verification queue entirely.

## 3. Create the OAuth 2.0 Client ID

1. Left sidebar → **APIs & Services** → **Credentials**.
2. **+ Create credentials** → **OAuth client ID**.
3. Application type: **Web application**.
4. Name: `bsusa-admin-prod` (this is what appears in the credentials
   list — purely internal, not shown to end users).
5. **Authorized JavaScript origins** — click **+ Add URI** and add:
   - `https://www.betterstartusa.org`
   - (optional for local testing, but recommended to add later when
     you need it: `http://localhost:3000`)
6. **Authorized redirect URIs** — leave empty. We use Google Identity
   Services (GIS) in the browser, which handles the token exchange
   entirely in a Google-hosted popup — no redirect to our site is
   needed.
7. Click **Create**.
8. A dialog shows the Client ID (format:
   `<digits>-<base32>.apps.googleusercontent.com`) and a Client Secret.
   **Copy the Client ID only. Discard the Client Secret — the browser
   flow does not use it.**

## 4. Store the Client ID in SSM — per environment

The admin authorizer Lambda reads the client ID from AWS SSM Parameter
Store at cold start. **Test and production environments use separate
parameters** so the test admin pool is isolated from the prod admin
pool (per the 2026-12-17 amendment §3 "admin security review").

You can reuse the same Google OAuth Client ID across environments, or
create a second client ID with authorized origin `http://localhost:3000`
for test. The example below reuses one.

```bash
# Test environment
aws ssm put-parameter \
  --region us-east-1 \
  --name /bsusa/admin/test/google_client_id \
  --type SecureString \
  --tier Standard \
  --value "<paste-your-client-id>.apps.googleusercontent.com" \
  --description "Google OAuth 2.0 Client ID for /admin in the test environment."

# Production environment (same value; separate parameter)
aws ssm put-parameter \
  --region us-east-1 \
  --name /bsusa/admin/prod/google_client_id \
  --type SecureString \
  --tier Standard \
  --value "<paste-your-client-id>.apps.googleusercontent.com" \
  --description "Google OAuth 2.0 Client ID for /admin in the prod environment."
```

Verify:

```bash
aws ssm get-parameter \
  --region us-east-1 \
  --name /bsusa/admin/test/google_client_id \
  --with-decryption \
  --query 'Parameter.Value' \
  --output text
```

## 5. Populate the admin allowlist — per environment

The authorizer only accepts tokens whose `email` claim matches an entry
in `/bsusa/admin/<env>/allowlist`. Format: a JSON array of lowercased
email strings.

**For Phase 1, both allowlists can contain just the president's dedicated
Workspace account.** Keep the allowlists small and align them with
whoever is actually authorized to operate the environment.

```bash
# Test allowlist — commonly includes the developer(s) actively deploying
# changes to the test stack.
aws ssm put-parameter \
  --region us-east-1 \
  --name /bsusa/admin/test/allowlist \
  --type SecureString \
  --tier Standard \
  --value '["president@betterstartusa.org"]' \
  --description "Authorized admin emails for /admin in the test environment."

# Production allowlist — the smallest set of people who should be able
# to touch real beneficiary data.
aws ssm put-parameter \
  --region us-east-1 \
  --name /bsusa/admin/prod/allowlist \
  --type SecureString \
  --tier Standard \
  --value '["president@betterstartusa.org"]' \
  --description "Authorized admin emails for /admin in the production environment."
```

Replace `president@betterstartusa.org` with the exact Workspace email(s)
you want granted admin access. **It must be a verified
`@betterstartusa.org` Workspace address; the authorizer rejects
`@gmail.com` and other domains unconditionally via the `hd` claim
check.**

To add a second admin later, overwrite the parameter with a two-element
array:

```bash
aws ssm put-parameter \
  --region us-east-1 \
  --name /bsusa/admin/prod/allowlist \
  --overwrite \
  --value '["president@betterstartusa.org","secretary@betterstartusa.org"]'
```

**Propagation times (documented max intervals):**

- The authorizer's own in-memory allowlist cache refreshes every 60s.
- The API Gateway authorizer-result cache is disabled (`TTL=0`), so no
  additional caching layer. A removed admin's next request is denied
  within **≤ 60 seconds** of the `aws ssm put-parameter --overwrite`.
- Google ID tokens live 1 hour. Even without the allowlist change, a
  token expires naturally within an hour of issue.

## 6. Add the Client ID to GitHub Actions secrets

The admin SPA shipped in PR-D needs the Client ID at **build time** to
initialize Google Identity Services in the browser.

1. Open https://github.com/goscha01/bsusa/settings/secrets/actions.
2. Click **New repository secret**.
3. Name: `NEXT_PUBLIC_GOOGLE_CLIENT_ID`
4. Value: the same `<digits>-<base32>.apps.googleusercontent.com` string
   you stored in SSM.
5. Click **Add secret**.
6. (Workflow pickup is automatic on the next push — no re-run needed.)

## 7. Smoke test

After steps 1–6 are complete and PR-D is deployed, smoke-test with:

```bash
# Replace with your actual API Gateway endpoint from CFN outputs
API=https://<api-id>.execute-api.us-east-1.amazonaws.com

# Unauthenticated: should return 401
curl -i "$API/admin/opportunities"

# With a bogus bearer: should return 401
curl -i -H "Authorization: Bearer not-a-real-token" "$API/admin/opportunities"
```

To test with a real Google ID token, use the GIS-powered admin SPA when
PR-D ships. Direct curl testing with a real token is doable but
requires generating one via `gcloud auth print-identity-token` on an
allowlisted Workspace account — your call whether to set that up.

## 8. Rotate

- **Client ID rotation**: in Google Cloud Console, create a new OAuth
  Client ID with the same origins, update SSM + the GitHub Actions
  secret, redeploy the frontend. Then delete the old client ID. Browser
  sessions on the old ID will be bounced to re-sign-in on the next
  request. Expected downtime: zero if the new ID is live before the
  old one is deleted.
- **Allowlist member rotation**: update the SSM parameter. Effective
  within 60 seconds per Lambda cold-start cache.

## 9. Revoke

To revoke all admin access immediately (per environment):

```bash
aws ssm put-parameter \
  --region us-east-1 \
  --name /bsusa/admin/prod/allowlist \
  --overwrite \
  --value '[]'

# Same for test:
aws ssm put-parameter \
  --region us-east-1 \
  --name /bsusa/admin/test/allowlist \
  --overwrite \
  --value '[]'
```

Each environment is independent. Revoking prod does not affect test and
vice versa. Takes effect within **≤ 60 seconds** of the write.

## References

- Google Identity Services ID token docs:
  https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
- `google-auth-library` Node SDK (used in the authorizer Lambda):
  https://github.com/googleapis/google-auth-library-nodejs
- Workspace organization domain policy:
  https://support.google.com/cloudidentity/answer/6304988

---

## 10. GitHub `repository_dispatch` token (for the admin "Publish"/"Rebuild" flow)

The admin UI's auto-rebuild on publish/unpublish/archive fires a
`repository_dispatch` event to `goscha01/bsusa`. The admin Lambda
reads a GitHub fine-grained PAT from AWS SSM
(`/bsusa/admin/gh_dispatch_token`) to make that API call. Without this
token the publication flow succeeds in DynamoDB but fails to trigger
the static-site rebuild; the admin UI reports the failure and offers a
"Retry rebuild" button.

### 10.1 No existing credential can be reused

The repo already stores:

- `AWS_ACCESS_KEY_ID` + `AWS_SECRET_ACCESS_KEY` (GH Actions) — scoped
  to AWS only; cannot authenticate to GitHub's REST API.
- Build-time `NEXT_PUBLIC_*` variables — not credentials.
- `AWS_CLOUDFRONT_DISTRIBUTION_ID`, `S3_BUCKET_NAME` — identifiers,
  not credentials.
- The GitHub Actions `GITHUB_TOKEN` inside the deploy workflow is
  scoped to the running workflow and cannot be exported to AWS for
  reuse.

A GitHub Apps installation token would also work and is slightly
more secure (automatic rotation, finer-grained audit, no per-user
ownership), but requires app registration + a private key stored in
SSM + token exchange code in the Lambda. For Phase 1 a fine-grained
PAT is the lightest-weight working option; migrate to a GitHub App
in Phase 2+ if the operator prefers.

### 10.2 Minimum permissions

Per the GitHub REST reference for `POST /repos/{owner}/{repo}/dispatches`,
the token needs the **`Contents` repository permission (Write)** on
`goscha01/bsusa`. That is the ONLY permission needed —

- `Actions (Write)` is NOT required. Dispatched workflows have their
  own GITHUB_TOKEN permissions derived from the workflow file.
- No `Metadata (Read)` beyond the implicit baseline.
- No organization-level permissions.

### 10.3 Create the PAT

1. Open https://github.com/settings/personal-access-tokens/new while
   signed in as a GitHub user that has Admin on `goscha01/bsusa`.
2. **Token name**: `bsusa-admin-dispatch-prod`.
3. **Expiration**: 90 days. (See §10.5 for rotation.)
4. **Resource owner**: `goscha01` (your personal account).
5. **Repository access**: **Only select repositories** →
   `goscha01/bsusa`. Do NOT grant access to all repos.
6. **Repository permissions**:
   - **Contents**: Read and write
   - Leave everything else as **No access** (default).
7. **Account permissions**: leave all as **No access** (default).
8. Click **Generate token**. Copy the token value (starts with
   `github_pat_`).

### 10.4 Store in SSM — restricted to the admin Lambda only

```bash
aws ssm put-parameter \
  --region us-east-1 \
  --name /bsusa/admin/gh_dispatch_token \
  --type SecureString \
  --tier Standard \
  --value "github_pat_..." \
  --description "Fine-grained GitHub PAT for admin Lambda repository_dispatch. Scope: goscha01/bsusa, Contents:write only. Rotate every 90 days."
```

Access control: the IAM policy on `bsusa-opp-admin-prod-role` grants
`ssm:GetParameter` on exactly this ARN and nothing else from the
admin namespace (see
[infra/cloudformation/opportunities-backend.yaml](cloudformation/opportunities-backend.yaml)).
The public Lambda role and the authorizer Lambda role do NOT have
access to this parameter.

### 10.5 Expiration + rotation

- **Expiration**: 90 days from creation. GitHub emails you ~7 days
  before expiry.
- **Rotation procedure**:
  1. Create a new PAT with the same scope (steps 10.3.1–10.3.8).
  2. Overwrite the SSM parameter:
     ```bash
     aws ssm put-parameter --overwrite --region us-east-1 \
       --name /bsusa/admin/gh_dispatch_token \
       --type SecureString \
       --value "github_pat_<NEW>"
     ```
  3. Wait 60 seconds for the Lambda cache to expire.
  4. Click "Retry rebuild" in the admin UI on any opportunity to
     confirm the new token works.
  5. Revoke the old PAT in GitHub settings (mandatory — leaving old
     PATs active is a standing compromise risk).
- **Rotation on compromise**: revoke immediately in GitHub, then
  rotate per the above procedure.
- **Rotation on personnel change**: if the PAT was created by a
  person who leaves the foundation, rotate before their GitHub access
  is removed.

### 10.6 Verify

With the SSM parameter populated, the admin UI's "Publish as Open"
button on any opportunity edit page should trigger a rebuild
automatically. The publication-state pill transitions:
"publishing…" → "published" in ~2 minutes. The audit log records
`opportunity_rebuild_auto` with `outcome: success`.
