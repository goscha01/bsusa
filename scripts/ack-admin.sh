#!/usr/bin/env bash
# BSUSA acknowledgment admin — IAM-only operator tool.
#
# Provides two operations:
#   reissue <pk>        Re-send the acknowledgment for the given record
#                       (re-enqueues an SQS message; the Ack Lambda handles
#                       idempotency via conditional UpdateItem).
#   presign <pk>        Mint a 15-minute presigned S3 URL to download the
#                       existing acknowledgment PDF for operator review.
#
# NO public HTTP endpoint for either operation. Both require the operator's
# AWS CLI credentials to have access to the SQS queue + DDB table + docs
# bucket. The ack Lambda's execution role does NOT grant presign capability
# — presign is intentionally kept off the automated path.
#
# Usage:
#   ./scripts/ack-admin.sh reissue 'SESSION#cs_test_a0...'
#   ./scripts/ack-admin.sh reissue 'INVOICE#in_1ABC...'
#   ./scripts/ack-admin.sh presign 'SESSION#cs_test_a0...'
#
set -euo pipefail

REGION="${AWS_REGION:-us-east-1}"
STRIPE_MODE="${STRIPE_MODE:-test}"
QUEUE_NAME="bsusa-donation-ack-queue-${STRIPE_MODE}"
TABLE="bsusa-donations-${STRIPE_MODE}"
BUCKET=""   # resolved from the record below

op="${1:-}"
pk="${2:-}"

if [ -z "$op" ] || [ -z "$pk" ]; then
  echo "Usage: $0 {reissue|presign} <pk>"
  echo "Examples:"
  echo "  $0 reissue 'SESSION#cs_test_a0...'"
  echo "  $0 presign 'INVOICE#in_1ABC...'"
  exit 2
fi

case "$pk" in
  SESSION#*|INVOICE#*) ;;
  *) echo "ERROR: pk must start with SESSION# or INVOICE#"; exit 2;;
esac

# Account guard — refuse to run unless operator is in the expected account.
EXPECTED_ACCT="094396338769"
ACTUAL_ACCT="$(aws sts get-caller-identity --query Account --output text)"
if [ "${ACTUAL_ACCT}" != "${EXPECTED_ACCT}" ]; then
  echo "ERROR: expected account ${EXPECTED_ACCT}, got ${ACTUAL_ACCT}. Refusing."
  exit 2
fi

case "$op" in
  reissue)
    echo "Re-enqueuing acknowledgment work for $pk"
    QUEUE_URL="$(aws sqs get-queue-url --region "${REGION}" --queue-name "${QUEUE_NAME}" --query QueueUrl --output text)"
    aws sqs send-message \
      --region "${REGION}" \
      --queue-url "${QUEUE_URL}" \
      --message-body "$(printf '{"pk":"%s","source":"admin-reissue","at":"%s"}' "$pk" "$(date -u +%Y-%m-%dT%H:%M:%SZ)")" \
      --query '{id:MessageId}'
    echo "Enqueued. Ack Lambda will process within ~5s + MaximumBatchingWindowInSeconds."
    echo "If status was 'issued' previously, the Lambda will refuse to re-generate; flip status first via DDB if intentionally forcing."
    ;;
  presign)
    echo "Fetching current acknowledgment S3 key for $pk"
    read -r KEY BUCKET < <(aws dynamodb get-item \
      --region "${REGION}" \
      --table-name "${TABLE}" \
      --key "$(printf '{"pk":{"S":"%s"}}' "$pk")" \
      --query '[Item.acknowledgmentS3Key.S, `bsusa-donation-docs-'"${STRIPE_MODE}"'-'"${EXPECTED_ACCT}"'`]' \
      --output text)
    if [ -z "$KEY" ] || [ "$KEY" = "None" ]; then
      echo "ERROR: no acknowledgmentS3Key on record — nothing to presign. Check acknowledgmentStatus first."
      exit 1
    fi
    echo "Bucket: $BUCKET"
    echo "Key:    $KEY"
    aws s3 presign "s3://${BUCKET}/${KEY}" --region "${REGION}" --expires-in 900
    echo ""
    echo "URL expires in 15 minutes. Share through secure channel only — this URL grants download access to the acknowledgment PDF."
    ;;
  *)
    echo "ERROR: unknown op '$op'. Use 'reissue' or 'presign'."
    exit 2
    ;;
esac
