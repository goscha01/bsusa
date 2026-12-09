# BSUSA submissions backend

One Lambda handles three routes:

- `POST /apply`     — participant program applications
- `POST /volunteer` — volunteer applications
- `POST /partner`   — professional / organizational partner inquiries

Submissions land in DynamoDB (`bsusa-submissions-<env>`). A generic
notification email (no personal or assessment detail) is sent to
`NOTIFY_TO` via SES.

## Local package

```bash
cd submissions-backend
npm ci
npm run package   # -> dist.zip
```

## Deploy (owner)

1. Verify SES identity for `NOTIFY_FROM` (e.g. `noreply@bsusa.org`) in the
   AWS SES console. In sandbox mode, verify `NOTIFY_TO` too.
2. Upload the package:
   ```bash
   aws s3 cp dist.zip s3://<lambda-artifact-bucket>/submissions-backend/latest.zip
   ```
3. Deploy the CloudFormation stack:
   ```bash
   aws cloudformation deploy \
     --stack-name bsusa-submissions-prod \
     --template-file ../infra/cloudformation/submissions-backend.yaml \
     --capabilities CAPABILITY_NAMED_IAM \
     --parameter-overrides \
       EnvName=prod \
       LambdaCodeBucket=<lambda-artifact-bucket> \
       LambdaCodeKey=submissions-backend/latest.zip \
       AllowedOrigin=https://www.bsusa.org \
       NotifyTo=info@bsusa.org \
       NotifyFrom="BSUSA Site <noreply@bsusa.org>" \
       IpHashSalt="<random-string>"
   ```
4. Copy the `ApiEndpoint` output and set
   `NEXT_PUBLIC_SUBMISSIONS_API_URL` in GitHub Actions secrets. Rebuild the
   website to activate the forms (otherwise they fall back to a
   "preview mode" success panel without storing submissions).

## Security notes

- CORS pinned to `ALLOWED_ORIGIN` only.
- Request size capped at 64 KB.
- Lightweight server-side validation (required fields, email format,
  length caps, whitelisted shapes).
- Honeypot field on every form; filtered client-side before POST.
- Client IPs are SHA-256 hashed with `IP_HASH_SALT` before storage —
  never written in clear.
- Notification email intentionally omits personal and assessment details.
- API Gateway stage-level throttling: 10 req/s steady, burst 20.
