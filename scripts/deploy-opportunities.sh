#!/usr/bin/env bash
# BSUSA Community Opportunities backend deployment.
#
# Deploys one of two stacks — `bsusa-opportunities-test` or
# `bsusa-opportunities-prod` — into the Geos AWS account. Refuses to
# run against an unknown account (defense in depth).
#
# Usage:
#   ENV_NAME=test  ./scripts/deploy-opportunities.sh        # default
#   ENV_NAME=prod  ./scripts/deploy-opportunities.sh
#   STACK_ONLY=1   ./scripts/deploy-opportunities.sh        # skip package+upload
#   PACKAGE_ONLY=1 ./scripts/deploy-opportunities.sh        # skip stack deploy
#   DRY_RUN=1      ./scripts/deploy-opportunities.sh        # print commands only
#
# Prereqs — one-time, owner-provided (prompted below if missing):
#   SSM parameters:
#     /bsusa/opp/<env>/ip_hash_salt     (SecureString, required at deploy time)
#     /bsusa/opp/<env>/notify_to        (SecureString, optional — CFN default used otherwise)
#     /bsusa/admin/google_client_id     (SecureString, needed before PR-D admin UI)
#     /bsusa/admin/allowlist            (SecureString, needed before PR-D admin UI)
#
# The deploy succeeds with the admin SSM params missing — the admin Lambda
# refuses all requests until operator populates them. Public reads + apply
# work the moment the stack is up.

set -euo pipefail

# Disable Git Bash / MSYS2 path auto-translation so `/bsusa/...` SSM parameter
# names aren't rewritten into Windows paths when invoked via the mingw64 shell.
# No effect on POSIX shells.
export MSYS_NO_PATHCONV=1
export MSYS2_ARG_CONV_EXCL="*"

ENV_NAME="${ENV_NAME:-test}"
if [ "${ENV_NAME}" != "test" ] && [ "${ENV_NAME}" != "prod" ]; then
  echo "ERROR: ENV_NAME must be 'test' or 'prod' (got '${ENV_NAME}')."
  exit 2
fi

REGION="${AWS_REGION:-us-east-1}"
STACK_NAME="bsusa-opportunities-${ENV_NAME}"
EXPECTED_ACCT="094396338769"

# -- account guard -----------------------------------------------------------
ACTUAL_ACCT="$(aws sts get-caller-identity --query Account --output text)"
echo "AWS account: ${ACTUAL_ACCT}"
if [ "${ACTUAL_ACCT}" != "${EXPECTED_ACCT}" ]; then
  echo "ERROR: expected Geos account ${EXPECTED_ACCT}, got ${ACTUAL_ACCT}. Refusing."
  exit 2
fi

BUCKET="bsusa-lambda-artifacts-${ACTUAL_ACCT}"
KEY="opportunities-backend/latest.zip"

echo "Region:      ${REGION}"
echo "Env:         ${ENV_NAME}"
echo "Stack:       ${STACK_NAME}"
echo "Artifact:    s3://${BUCKET}/${KEY}"
echo ""

dry() { if [ -n "${DRY_RUN:-}" ]; then echo "+ $*"; else "$@"; fi }

# -- artifact bucket --------------------------------------------------------
echo ">>> Ensuring artifact bucket exists"
if aws s3api head-bucket --bucket "${BUCKET}" --region "${REGION}" 2>/dev/null; then
  echo "    bucket already exists"
else
  dry aws s3 mb "s3://${BUCKET}" --region "${REGION}"
  dry aws s3api put-bucket-tagging --bucket "${BUCKET}" --tagging 'TagSet=[{Key=Project,Value=bsusa}]'
  dry aws s3api put-public-access-block --bucket "${BUCKET}" --public-access-block-configuration 'BlockPublicAcls=true,BlockPublicPolicy=true,IgnorePublicAcls=true,RestrictPublicBuckets=true'
  dry aws s3api put-bucket-encryption --bucket "${BUCKET}" --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
fi

# -- package lambda ---------------------------------------------------------
if [ -z "${STACK_ONLY:-}" ]; then
  echo ""
  echo ">>> Packaging Lambda bundle"
  pushd opportunities-backend >/dev/null
  dry rm -rf dist dist.zip
  dry npm ci --omit=dev
  dry mkdir -p dist
  dry cp -r opp-public.mjs opp-admin.mjs admin-authorizer.mjs lib node_modules package.json dist/
  # Prefer `zip` (POSIX), fall back to python's zipfile module (Windows + Git Bash).
  if command -v zip >/dev/null 2>&1; then
    dry sh -c "(cd dist && zip -qr ../dist.zip .)"
  elif command -v python >/dev/null 2>&1; then
    dry sh -c "(cd dist && python -c \"import zipfile,os
with zipfile.ZipFile('../dist.zip','w',zipfile.ZIP_DEFLATED) as z:
    for root,dirs,files in os.walk('.'):
        for f in files:
            full=os.path.join(root,f)
            z.write(full, os.path.relpath(full,'.'))\")"
  else
    echo "ERROR: neither 'zip' nor 'python' available — install one." >&2
    exit 3
  fi
  popd >/dev/null

  echo ""
  echo ">>> Uploading to s3://${BUCKET}/${KEY}"
  dry aws s3 cp opportunities-backend/dist.zip "s3://${BUCKET}/${KEY}" --region "${REGION}"
fi

if [ -n "${PACKAGE_ONLY:-}" ]; then
  echo "PACKAGE_ONLY set, stopping before stack deploy."
  exit 0
fi

# -- SSM param presence check (do NOT print values) -------------------------
echo ""
echo ">>> Verifying required SSM parameter: ip_hash_salt"
if ! aws ssm get-parameter --name "/bsusa/opp/${ENV_NAME}/ip_hash_salt" --region "${REGION}" >/dev/null 2>&1; then
  # Generate a random salt and populate it. Random is fine — the salt
  # protects against rainbow tables on IP values, not external knowledge.
  SALT_VALUE="$(head -c 48 /dev/urandom | base64 | tr -d '/+=' | head -c 32)"
  echo "    ip_hash_salt missing — populating with freshly-generated 32-char value"
  dry aws ssm put-parameter --region "${REGION}" \
    --name "/bsusa/opp/${ENV_NAME}/ip_hash_salt" \
    --type SecureString --tier Standard \
    --value "${SALT_VALUE}" \
    --description "IP hash salt for the bsusa-opportunities-${ENV_NAME} Lambdas."
else
  echo "    ip_hash_salt  ✓ present"
fi

# Admin-side SSM params are OPTIONAL at deploy time. The authorizer
# fail-closes when they're missing; admins can't reach /admin/* but
# /public/* works fine.
echo ""
echo ">>> Checking optional admin SSM parameters"
for p in "/bsusa/admin/google_client_id" "/bsusa/admin/allowlist"; do
  if aws ssm get-parameter --name "$p" --region "${REGION}" >/dev/null 2>&1; then
    echo "    ${p}  ✓ present"
  else
    echo "    ${p}  — missing (admin API will refuse all /admin/* requests until populated)"
  fi
done

# -- SES verification ------------------------------------------------------
echo ""
echo ">>> Checking SES identity for From address"
if aws ses get-identity-verification-attributes --identities betterstartusa.org --region "${REGION}" >/dev/null 2>&1; then
  STATUS="$(aws ses get-identity-verification-attributes --identities betterstartusa.org --region "${REGION}" --query 'VerificationAttributes."betterstartusa.org".VerificationStatus' --output text)"
  if [ "${STATUS}" = "Success" ]; then
    echo "    betterstartusa.org SES identity  ✓ verified"
  else
    echo "    betterstartusa.org SES identity  ⚠ status=${STATUS}"
  fi
fi

# -- optional: regenerate IpHashSalt via CFN parameter -------------------------
IP_HASH_SALT_VALUE="$(aws ssm get-parameter --name "/bsusa/opp/${ENV_NAME}/ip_hash_salt" --with-decryption --region "${REGION}" --query 'Parameter.Value' --output text)"

# -- CloudFormation deploy --------------------------------------------------
echo ""
echo ">>> Deploying CloudFormation stack ${STACK_NAME}"
dry aws cloudformation deploy \
  --stack-name "${STACK_NAME}" \
  --template-file infra/cloudformation/opportunities-backend.yaml \
  --parameter-overrides \
      EnvName="${ENV_NAME}" \
      LambdaCodeBucket="${BUCKET}" \
      IpHashSalt="${IP_HASH_SALT_VALUE}" \
  --capabilities CAPABILITY_NAMED_IAM \
  --region "${REGION}" \
  --tags Project=bsusa Env="${ENV_NAME}" Component=opportunities

echo ""
echo ">>> Forcing Lambda code refresh (CFN only updates when LambdaCodeKey changes)"
for fn in bsusa-opp-public bsusa-opp-admin bsusa-admin-authorizer; do
  dry aws lambda update-function-code \
    --function-name "${fn}-${ENV_NAME}" \
    --s3-bucket "${BUCKET}" \
    --s3-key "${KEY}" \
    --region "${REGION}" \
    --publish >/dev/null || echo "    (${fn}-${ENV_NAME} update skipped — stack may be fresh and Lambda not created yet)"
done

echo ""
echo ">>> Stack outputs"
aws cloudformation describe-stacks \
  --stack-name "${STACK_NAME}" \
  --region "${REGION}" \
  --query 'Stacks[0].Outputs' \
  --output table

API_ENDPOINT="$(aws cloudformation describe-stacks --stack-name "${STACK_NAME}" --region "${REGION}" --query 'Stacks[0].Outputs[?OutputKey==`ApiEndpoint`].OutputValue' --output text)"

echo ""
echo "=================================================================="
echo "Deploy complete. Next steps:"
echo ""
echo "1. Seed SwimRight opportunity into DynamoDB (one-time):"
echo "     (cd opportunities-backend && ENV_NAME=${ENV_NAME} node seed-swimright.mjs)"
echo ""
echo "2. Smoke test the public endpoint:"
echo "     curl -i ${API_ENDPOINT}/public/opportunities/"
echo "     curl -i ${API_ENDPOINT}/public/opportunities/adaptive-swimming/"
echo ""
echo "3. Admin endpoints require operator to complete Google OAuth setup:"
echo "     See infra/google-oauth-setup-guide.md"
echo ""
echo "4. PR-C (frontend wire-up) needs the API URL as a GitHub secret:"
echo "     gh secret set NEXT_PUBLIC_OPPORTUNITIES_API_URL -R goscha01/bsusa \\"
echo "       -b '${API_ENDPOINT}'"
echo "=================================================================="
