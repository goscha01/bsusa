/**
 * BSUSA acknowledgment Lambda — SQS-triggered.
 *
 * Reliability model:
 *  - SQS source with visibility timeout 180s (3x our generous 60s runtime)
 *    and a DLQ configured in CloudFormation. Failures go to DLQ after 3
 *    receives — an operator reviews and either re-sends or routes the
 *    donation through manual acknowledgment.
 *  - Email delivery failures NEVER mark the donation as failed. The
 *    donation record stays "paid"; only acknowledgmentStatus flips.
 *  - DDB conditional update on acknowledgmentStatus prevents duplicate
 *    PDFs + duplicate emails on SQS redelivery.
 *
 * Trigger payloads (enqueued by webhook.mjs):
 *  - { pk: "SESSION#cs_test_..." }   → one-time donation or first-invoice
 *                                      subscription acknowledgment
 *  - { pk: "INVOICE#in_..." }        → recurring monthly installment
 *                                      acknowledgment (NOT the initial
 *                                      subscription invoice — that lives
 *                                      on the SESSION record)
 *
 * Environment:
 *   DDB_TABLE              DynamoDB table holding SESSION/INVOICE records
 *   DOCS_BUCKET            Private S3 bucket for PDFs
 *   SES_FROM               e.g. "Better Start USA Foundation <donations@betterstartusa.org>"
 *   SES_REPLY_TO           e.g. "donations@betterstartusa.org"
 *   SES_CONFIGURATION_SET  (optional) for bounce/complaint tracking
 */

import { ddb, TABLE, GetCommand, UpdateCommand } from "./lib/ddb.mjs";
import { flDisclosurePlainText } from "./lib/fl-disclosure.mjs";
import { buildAcknowledgmentPdf, buildAckReference } from "./lib/pdf.mjs";
import { putAcknowledgmentPdf } from "./lib/docs-store.mjs";
import { sendAcknowledgmentEmail } from "./lib/mailer.mjs";

const DOCS_BUCKET = process.env.DOCS_BUCKET;
const SES_FROM = process.env.SES_FROM;
const SES_REPLY_TO = process.env.SES_REPLY_TO;
const SES_CONFIGURATION_SET = process.env.SES_CONFIGURATION_SET;

/**
 * SQS event handler. Processes each message independently and uses the
 * batch-item-failure protocol to retry only the failing messages.
 */
export async function handler(event) {
  const batchItemFailures = [];
  for (const record of event.Records || []) {
    try {
      await processMessage(JSON.parse(record.body));
    } catch (err) {
      console.error("ack_message_failed", { messageId: record.messageId, err: err?.message });
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
}

async function processMessage(msg) {
  const pk = msg?.pk;
  if (typeof pk !== "string" || !pk.startsWith("SESSION#") && !pk.startsWith("INVOICE#")) {
    throw new Error(`invalid pk on message: ${pk}`);
  }

  const record = await loadRecord(pk);
  if (!record) {
    console.log("ack_record_not_found_yet", { pk });
    // SESSION may not exist yet if webhook enqueued before settlement
    // finished writing — throw so SQS retries after the visibility timeout.
    throw new Error("record_not_found");
  }

  const eligibility = checkEligibility(record);
  if (!eligibility.eligible) {
    console.log("ack_ineligible", { pk, reason: eligibility.reason });
    await markStatus(pk, eligibility.reason === "already_issued" ? record.acknowledgmentStatus : eligibility.reason);
    return;
  }

  const donor = await resolveDonor(record);
  if (!donor.legalName) {
    // Individual donor without a captured name — issue the acknowledgment
    // under a generic "Individual donor" label referencing the donation
    // reference, so the record is legally valid even without name capture.
    donor.legalName = "Individual donor";
  }

  const reference = buildAckReference({
    donationDate: record.paidAt || record.completedAt,
    sessionId: pk.startsWith("SESSION#") ? record.sessionId : undefined,
    invoiceId: pk.startsWith("INVOICE#") ? record.invoiceId : undefined,
  });

  const pdfBytes = await buildAcknowledgmentPdf({
    donor,
    donationDate: record.paidAt || record.completedAt || record.createdAt,
    amountCents: record.amountReceivedCents ?? record.amountPaidCents ?? record.amountCents,
    currency: record.currency || "usd",
    contributionType: record.contributionType || "charitable_donation",
    reference,
    paymentMethodDescription: "Card payment (processed by Stripe)",
  });

  const filename = `${reference}.pdf`;
  const stored = await putAcknowledgmentPdf({
    bucket: DOCS_BUCKET,
    pdfBytes,
    reference,
    donationDate: record.paidAt || record.completedAt,
    metadata: {
      pk,
      donor_id: record.donorId || "",
      donor_type: record.donorType || "",
      contribution_type: record.contributionType || "",
    },
  });

  // Reserve the ack atomically: only one message ever gets to actually send
  // the email. Subsequent SQS redeliveries see status=issued and return.
  const now = new Date().toISOString();
  try {
    await ddb.send(new UpdateCommand({
      TableName: TABLE,
      Key: { pk },
      UpdateExpression: `
        SET acknowledgmentStatus = :issued,
            acknowledgmentDocumentId = :docId,
            acknowledgmentS3Key = :key,
            acknowledgmentReference = :ref,
            acknowledgmentSentAt = :t
      `,
      ConditionExpression: "attribute_not_exists(acknowledgmentStatus) OR acknowledgmentStatus IN (:pending_issue, :pending_review_approved)",
      ExpressionAttributeValues: {
        ":issued": "issued",
        ":docId": stored.docId,
        ":key": stored.key,
        ":ref": reference,
        ":t": now,
        ":pending_issue": "pending_issue",
        ":pending_review_approved": "pending_review_approved",
      },
    }));
  } catch (err) {
    if (err?.name === "ConditionalCheckFailedException") {
      console.log("ack_already_issued_during_race", { pk });
      return;
    }
    throw err;
  }

  // Send email AFTER reserving. If SES fails, the DDB record is already in
  // "issued" state — we flip it to "issue_failed" so an operator sees it.
  const subject = record.donorType === "organization"
    ? `Donation acknowledgment — ${donor.legalName}`
    : `Your donation acknowledgment — Better Start USA Foundation`;

  const textBody = buildEmailBody(record, donor, reference);

  let messageId = null;
  try {
    messageId = await sendAcknowledgmentEmail({
      from: SES_FROM,
      replyTo: SES_REPLY_TO,
      to: donor.receiptEmail,
      subject,
      textBody,
      pdfFilename: filename,
      pdfBytes,
      configurationSetName: SES_CONFIGURATION_SET,
    });
  } catch (err) {
    console.error("ack_email_failed", { pk, err: err?.message });
    await ddb.send(new UpdateCommand({
      TableName: TABLE,
      Key: { pk },
      UpdateExpression: "SET acknowledgmentStatus = :s, acknowledgmentLastError = :e, acknowledgmentLastErrorAt = :t",
      ExpressionAttributeValues: {
        ":s": "issue_failed",
        ":e": (err?.message || "unknown").slice(0, 400),
        ":t": new Date().toISOString(),
      },
    }));
    // DO NOT re-throw: the PDF is generated and recorded; a retry would
    // generate a second PDF. Operator reissue flow handles email resends.
    return;
  }

  await ddb.send(new UpdateCommand({
    TableName: TABLE,
    Key: { pk },
    UpdateExpression: "SET acknowledgmentMessageId = :mid",
    ExpressionAttributeValues: { ":mid": messageId },
  }));
  console.log("ack_sent", { pk, reference, docId: stored.docId, messageId });
}

async function loadRecord(pk) {
  const res = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk } }));
  return res.Item || null;
}

/**
 * Decide whether the record is eligible for an automated PDF acknowledgment.
 *
 * Eligible when:
 *   - Payment is confirmed
 *   - Acknowledgment lane is pending_issue (not pending_review for sponsorship)
 *   - Not already issued (idempotency)
 *   - For INVOICE records: only renewals (not the initial subscription
 *     invoice — that money is already acknowledged on the SESSION record).
 */
export function checkEligibility(record) {
  if (!record) return { eligible: false, reason: "not_found" };
  if (record.pk?.startsWith("SESSION#")) {
    if (record.status !== "completed") return { eligible: false, reason: "session_not_completed" };
  } else if (record.pk?.startsWith("INVOICE#")) {
    if (record.status !== "paid") return { eligible: false, reason: "invoice_not_paid" };
    if (record.isInitialSubscriptionInvoice) return { eligible: false, reason: "duplicate_of_session_ack" };
  } else {
    return { eligible: false, reason: "unsupported_pk" };
  }
  if (record.contributionType === "corporate_sponsorship") return { eligible: false, reason: "requires_review" };
  if (record.acknowledgmentStatus === "issued") return { eligible: false, reason: "already_issued" };
  if (record.acknowledgmentStatus === "pending_review") return { eligible: false, reason: "pending_review" };
  return { eligible: true };
}

/**
 * Pull donor identity off the record. For INVOICE records (recurring
 * renewals) we have to look up the original SESSION to recover the full
 * organization payload (legalName, mailing address, contactName), since
 * only the SESSION row carries the organization block from the checkout.
 */
async function resolveDonor(record) {
  if (record.legalDonorName || record.mailingAddress) {
    return {
      legalName: record.legalDonorName || "",
      contactName: record.contactName || "",
      receiptEmail: record.receiptEmail || record.donorEmail || record.email || "",
      mailingAddress: record.mailingAddress || null,
    };
  }
  // INVOICE record → walk back to SESSION via subscription id.
  if (record.pk?.startsWith("INVOICE#") && record.subscriptionId) {
    const session = await findSessionBySubscription(record.subscriptionId);
    if (session) {
      return {
        legalName: session.legalDonorName || "",
        contactName: session.contactName || "",
        receiptEmail: session.receiptEmail || session.donorEmail || session.email || "",
        mailingAddress: session.mailingAddress || null,
      };
    }
  }
  return {
    legalName: "",
    contactName: "",
    receiptEmail: record.donorEmail || record.email || "",
    mailingAddress: null,
  };
}

async function findSessionBySubscription(subscriptionId) {
  // Minimal backstop — a stable per-subscription lookup requires an
  // additional GSI. For PR B, we rely on INVOICE records inheriting donor
  // fields from the SESSION via webhook propagation (PR A already does
  // this for donorId/donorType/contributionType — PR C will extend it to
  // legalDonorName + mailingAddress). If both avenues miss, we still
  // acknowledge under the generic donor label and log for operator review.
  console.warn("session_lookup_by_subscription_not_implemented", { subscriptionId });
  return null;
}

async function markStatus(pk, status) {
  try {
    await ddb.send(new UpdateCommand({
      TableName: TABLE,
      Key: { pk },
      UpdateExpression: "SET acknowledgmentStatus = :s, acknowledgmentCheckedAt = :t",
      ExpressionAttributeValues: { ":s": status, ":t": new Date().toISOString() },
    }));
  } catch (err) {
    console.error("mark_status_failed_nonfatal", { pk, status, err: err?.message });
  }
}

function buildEmailBody(record, donor, reference) {
  const amountCents = record.amountReceivedCents ?? record.amountPaidCents ?? record.amountCents ?? 0;
  const amount = `$${(amountCents / 100).toFixed(2)} USD`;
  const dateIso = record.paidAt || record.completedAt || record.createdAt || new Date().toISOString();
  const lines = [
    "Thank you for your contribution to Better Start USA Foundation, Inc.",
    "",
    `Amount: ${amount}`,
    `Date:   ${dateIso.slice(0, 10)}`,
    `Reference: ${reference}`,
    "",
    "A branded PDF acknowledgment is attached. Please keep it with your tax records.",
    "",
    "If you have any questions about your donation, reply to this email or write donations@betterstartusa.org.",
    "",
    "Better Start USA Foundation, Inc. is a 501(c)(3) public charity (EIN 43-2597508).",
    "",
    "----",
    flDisclosurePlainText(),
  ];
  return lines.join("\n");
}
