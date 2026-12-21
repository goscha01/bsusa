#!/usr/bin/env bash
# BSUSA Stripe donation backend — one-shot test-mode deployment.
#
# Deploys the test-mode CloudFormation stack into the active AWS account.
# Will refuse to run against an unknown account (defense in depth).
#
# Prereqs — one time, owner-provided:
#   1. BSUSA-owned Stripe account exists; copy the sk_test_... key.
#   2. SSM SecureString parameters populated. The script will prompt if missing.
#
# Idempotent: re-runnable to repackage code or update stack.
#
# Usage:
#   ./scripts/deploy-stripe-test.sh                   # package + deploy
#   STACK_ONLY=1 ./scripts/deploy-stripe-test.sh      # skip package/upload
#   PACKAGE_ONLY=1 ./scripts/deploy-stripe-test.sh    # skip stack deploy
#   DRY_RUN=1 ./scripts/deploy-stripe-test.sh         # print steps only
set -euo pipefail

REGION="${AWS_REGION:-us-east-1}"
STRIPE_MODE="${STRIPE_MODE:-test}"
STACK_NAME="bsusa-stripe-${STRIPE_MODE}"
EXPECTED_GEOS_ACCT="094396338769"

# -- account guard -----------------------------------------------------------
ACTUAL_ACCT="$(aws sts get-caller-identity --query Account --output text)"
echo "AWS account: ${ACTUAL_ACCT}"
if [ "${ACTUAL_ACCT}" != "${EXPECTED_GEOS_ACCT}" ]; then
  echo "ERROR: expected Geos account ${EXPECTED_GEOS_ACCT}, got ${ACTUAL_ACCT}. Refusing."
  exit 2
fi

BUCKET="bsusa-lambda-artifacts-${ACTUAL_ACCT}"
KEY="donation-backend/latest.zip"

echo "Region:      ${REGION}"
echo "Stripe mode: ${STRIPE_MODE}"
echo "Stack name:  ${STACK_NAME}"
echo "Artifact:    s3://${BUCKET}/${KEY}"
echo ""

dry() { if [ -n "${DRY_RUN:-}" ]; then echo "+ $*"; else "$@"; fi }

# -- artifact bucket --------------------------------------------------------
echo ">>> Ensuring artifact bucket exists"
if aws s3api head-bucket --bucket "${BUCKET}" --region "${REGION}" 2>/dev/null; then
  echo "    bucket already exists"
else
  dry aws s3 mb "s3://${BUCKET}" --region "${REGION}"
  dry aws s3api put-bucket-tagging --bucket "${BUCKET}" --tagging 'TagSet=[{Key=Project,Value=bsusa},{Key=Env,Value='"${STRIPE_MODE}"'}]'
  dry aws s3api put-public-access-block --bucket "${BUCKET}" --public-access-block-configuration 'BlockPublicAcls=true,BlockPublicPolicy=true,IgnorePublicAcls=true,RestrictPublicBuckets=true'
  dry aws s3api put-bucket-encryption --bucket "${BUCKET}" --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
fi

# -- package lambda ---------------------------------------------------------
if [ -z "${STACK_ONLY:-}" ]; then
  echo ""
  echo ">>> Packaging Lambda bundle"
  pushd donation-backend >/dev/null
  dry rm -rf dist dist.zip node_modules
  dry npm ci --omit=dev
  dry mkdir -p dist
  dry cp -r checkout.mjs webhook.mjs session.mjs acknowledgment.mjs lib node_modules package.json dist/
  dry sh -c "(cd dist && zip -qr ../dist.zip .)"
  popd >/dev/null

  echo ""
  echo ">>> Uploading to s3://${BUCKET}/${KEY}"
  dry aws s3 cp donation-backend/dist.zip "s3://${BUCKET}/${KEY}" --region "${REGION}"
fi

if [ -n "${PACKAGE_ONLY:-}" ]; then
  echo "PACKAGE_ONLY set, stopping before stack deploy."
  exit 0
fi

# -- SSM param presence check (do NOT print values) -------------------------
echo ""
echo ">>> Verifying SSM parameters are populated"
MISSING=0
for p in "/bsusa/stripe/${STRIPE_MODE}/secret_key" "/bsusa/stripe/${STRIPE_MODE}/webhook_secret"; do
  if aws ssm get-parameter --name "$p" --region "${REGION}" >/dev/null 2>&1; then
    echo "    ${p}  ✓ present"
  else
    echo "    ${p}  ✗ missing"
    MISSING=1
  fi
done
if [ "$MISSING" = "1" ]; then
  echo ""
  echo "One or more SSM SecureString parameters are missing. Set them with:"
  echo ""
  echo "  aws ssm put-parameter --region ${REGION} \\"
  echo "    --name /bsusa/stripe/${STRIPE_MODE}/secret_key \\"
  echo "    --type SecureString --tier Standard \\"
  echo "    --value \"\$STRIPE_SECRET_KEY\""
  echo ""
  echo "  aws ssm put-parameter --region ${REGION} \\"
  echo "    --name /bsusa/stripe/${STRIPE_MODE}/webhook_secret \\"
  echo "    --type SecureString --tier Standard \\"
  echo "    --value \"\$STRIPE_WEBHOOK_SECRET\""
  echo ""
  echo "Then re-run this script. Lambdas will fail cleanly until both are set."
  echo "(Proceeding with stack deploy so the API endpoint is available for"
  echo " Stripe webhook registration; checkout + webhook will return 500"
  echo " until SSM params are in place.)"
fi

# -- CloudFormation deploy --------------------------------------------------
echo ""
echo ">>> Deploying CloudFormation stack ${STACK_NAME}"
dry aws cloudformation deploy \
  --stack-name "${STACK_NAME}" \
  --template-file infra/cloudformation/stripe-backend.yaml \
  --parameter-overrides StripeMode="${STRIPE_MODE}" LambdaCodeBucket="${BUCKET}" \
  --capabilities CAPABILITY_NAMED_IAM \
  --region "${REGION}" \
  --tags Project=bsusa Env="${STRIPE_MODE}"

echo ""
echo ">>> Fetching stack outputs"
aws cloudformation describe-stacks \
  --stack-name "${STACK_NAME}" \
  --region "${REGION}" \
  --query 'Stacks[0].Outputs' \
  --output table

API_ENDPOINT="$(aws cloudformation describe-stacks --stack-name "${STACK_NAME}" --region "${REGION}" --query 'Stacks[0].Outputs[?OutputKey==`ApiEndpoint`].OutputValue' --output text)"

echo ""
echo "=================================================================="
echo "Deploy complete. Next owner steps:"
echo ""
echo "1. Register webhook in Stripe dashboard"
echo "   Dashboard: https://dashboard.stripe.com/${STRIPE_MODE}/webhooks"
echo "   Endpoint:  ${API_ENDPOINT}/webhook"
echo "   Events:    checkout.session.completed, checkout.session.expired,"
echo "              checkout.session.async_payment_failed, invoice.paid,"
echo "              invoice.payment_failed, customer.subscription.updated,"
echo "              customer.subscription.deleted, charge.refunded"
echo "   Copy the webhook signing secret (whsec_...), then:"
echo ""
echo "     aws ssm put-parameter --region ${REGION} --overwrite \\"
echo "       --name /bsusa/stripe/${STRIPE_MODE}/webhook_secret \\"
echo "       --type SecureString --tier Standard \\"
echo "       --value \"whsec_...\""
echo ""
echo "2. Add the two GitHub secrets so the donation form activates on build:"
echo ""
echo "     gh secret set NEXT_PUBLIC_DONATION_API_URL -R goscha01/bsusa \\"
echo "       -b '${API_ENDPOINT}'"
echo "     gh secret set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY -R goscha01/bsusa \\"
echo "       -b 'pk_test_...'"
echo ""
echo "3. Push any commit to master (or re-run the deploy workflow) so the"
echo "   Next.js build picks up the new env vars and the donation form"
echo "   renders in test mode."
echo "=================================================================="
