import { stripe } from "./lib/stripe.mjs";
import { getParam } from "./lib/config.mjs";
import { ddb, TABLE, PutCommand, UpdateCommand } from "./lib/ddb.mjs";
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";

const EVENT_TTL_DAYS = 30;
const ACK_QUEUE_URL = process.env.ACK_QUEUE_URL || "";

const sqs = ACK_QUEUE_URL ? new SQSClient({}) : null;

export async function handler(event) {
  const sig = event.headers?.["stripe-signature"] || event.headers?.["Stripe-Signature"];
  if (!sig) return { statusCode: 400, body: "missing_signature" };

  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body || "", "base64").toString("utf8")
    : (event.body || "");

  const whsec = await getParam(process.env.WEBHOOK_SECRET_PARAM);
  const s = await stripe();

  let evt;
  try {
    evt = s.webhooks.constructEvent(rawBody, sig, whsec);
  } catch (err) {
    console.error("webhook_signature_failed", { err: err?.message });
    return { statusCode: 400, body: "invalid_signature" };
  }

  // A5: SETTLEMENT FIRST. Every settlement operation is idempotent (PutItem
  // with deterministic pk from Stripe IDs, UpdateItem SETs on scalar fields).
  // Running settlement before the dedupe marker means a retry re-runs
  // settlement and reaches the same final state. On duplicate delivery the
  // marker write below returns ConditionalCheckFailed — we respond 200
  // because settlement already succeeded.
  try {
    await settle(evt);
  } catch (err) {
    console.error("event_processing_failed", { eventId: evt.id, type: evt.type, err: err?.message });
    return { statusCode: 500, body: "processing_failed" };
  }

  try {
    await ddb.send(new PutCommand({
      TableName: TABLE,
      Item: {
        pk: `EVENT#${evt.id}`,
        eventType: evt.type,
        receivedAt: new Date().toISOString(),
        ttl: Math.floor(Date.now() / 1000) + EVENT_TTL_DAYS * 86400,
      },
      ConditionExpression: "attribute_not_exists(pk)",
    }));
  } catch (err) {
    if (err?.name === "ConditionalCheckFailedException") {
      return { statusCode: 200, body: "duplicate_safely_reprocessed" };
    }
    console.error("ddb_put_event_marker_failed_nonfatal", { eventId: evt.id, err: err?.message });
  }

  return { statusCode: 200, body: "ok" };
}

async function resolveObject(evt, type) {
  if (evt.data?.object) return evt.data.object;
  const id = evt.related_object?.id;
  if (!id) throw new Error(`webhook event ${evt.id} has neither data.object nor related_object.id`);
  const s = await stripe();
  if (type.startsWith("checkout.session.")) return s.checkout.sessions.retrieve(id);
  if (type.startsWith("invoice.")) return s.invoices.retrieve(id);
  if (type.startsWith("customer.subscription.")) return s.subscriptions.retrieve(id);
  if (type.startsWith("charge.")) return s.charges.retrieve(id);
  throw new Error(`webhook event ${evt.id} (type=${evt.type}) — don't know how to fetch related object`);
}

/**
 * Extract donorId / donorType / contributionType from a Stripe object's
 * metadata, falling back along the object → subscription → customer chain.
 * Each hop is one API call, so we only climb when we have to.
 */
async function resolveDonorContext(obj, kind) {
  const direct = readRoutingMeta(obj?.metadata);
  if (direct.donorId) return direct;

  const s = await stripe();

  // Invoice: subscription_details?.metadata mirrors subscription.metadata on
  // most invoices, but not all (e.g. manually-created invoices). If missing,
  // fetch the subscription.
  if (kind === "invoice") {
    const inlined = readRoutingMeta(obj?.subscription_details?.metadata);
    if (inlined.donorId) return inlined;
    if (obj?.subscription) {
      try {
        const sub = await s.subscriptions.retrieve(obj.subscription);
        const fromSub = readRoutingMeta(sub?.metadata);
        if (fromSub.donorId) return fromSub;
      } catch (e) {
        console.error("resolve_sub_for_invoice_failed", { err: e?.message });
      }
    }
  }

  // Charge: metadata is NOT inherited from payment_intent automatically.
  // Fetch the PI to recover routing info set at checkout time.
  if (kind === "charge" && obj?.payment_intent) {
    try {
      const pi = await s.paymentIntents.retrieve(obj.payment_intent);
      const fromPi = readRoutingMeta(pi?.metadata);
      if (fromPi.donorId) return fromPi;
    } catch (e) {
      console.error("resolve_pi_for_charge_failed", { err: e?.message });
    }
  }

  // Customer fallback (works for invoices + charges with a customer).
  if (obj?.customer && typeof obj.customer === "string") {
    try {
      const cust = await s.customers.retrieve(obj.customer);
      const fromCust = readRoutingMeta(cust?.metadata);
      if (fromCust.donorId) return fromCust;
    } catch (e) {
      console.error("resolve_customer_failed", { err: e?.message });
    }
  }

  return direct;
}

function readRoutingMeta(md) {
  if (!md || typeof md !== "object") return {};
  return {
    donorId: md.donor_id || undefined,
    donorType: md.donor_type || undefined,
    contributionType: md.contribution_type || undefined,
    acknowledgmentStatus: md.ack_status || undefined,
    campaign: md.campaign || undefined,
    source: md.source || undefined,
  };
}

function isoFromUnix(sec) {
  return sec ? new Date(sec * 1000).toISOString() : null;
}

async function settle(evt) {
  // Stripe's v2-namespaced destinations deliver event types prefixed with
  // "v1." (e.g. "v1.checkout.session.completed"). Classic destinations
  // deliver the unprefixed form. Normalize so a single switch handles both.
  const type = evt.type.replace(/^v1\./, "");
  switch (type) {
    case "checkout.session.completed": {
      const session = await resolveObject(evt, type);
      const ctx = await resolveDonorContext(session, "session");
      const nowIso = new Date().toISOString();
      await ddb.send(new UpdateCommand({
        TableName: TABLE,
        Key: { pk: `SESSION#${session.id}` },
        UpdateExpression: `
          SET #s = :s,
              completedAt = :t,
              paidAt = :t,
              amountReceivedCents = :a,
              donorEmail = :e,
              stripeCustomerId = :c,
              stripeSubscriptionId = :sub,
              stripePaymentIntentId = :pi,
              paymentStatus = :ps,
              amountRecordedInInvoice = :aii,
              donorId = if_not_exists(donorId, :did),
              donorType = if_not_exists(donorType, :dt),
              contributionType = if_not_exists(contributionType, :ct),
              acknowledgmentStatus = if_not_exists(acknowledgmentStatus, :ack)
        `,
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":s": "completed",
          ":t": nowIso,
          ":a": session.amount_total ?? null,
          ":e": session.customer_details?.email || session.customer_email || null,
          ":c": session.customer || null,
          ":sub": session.subscription || null,
          ":pi": session.payment_intent || null,
          ":ps": session.payment_status || null,
          // A6: for subscriptions the same money also lands on the first
          // invoice.paid event. Reports use this flag to avoid double-counting.
          ":aii": session.mode === "subscription",
          ":did": ctx.donorId || `anon:${session.id}`,
          ":dt": ctx.donorType || "individual",
          ":ct": ctx.contributionType || "charitable_donation",
          ":ack": ctx.acknowledgmentStatus || "pending_issue",
        },
      }));
      // Enqueue acknowledgment work. PR B's ack Lambda will verify
      // eligibility (completed status + not a sponsorship + not already
      // issued) and generate + email the PDF.
      await enqueueAck({ pk: `SESSION#${session.id}` });
      break;
    }
    case "checkout.session.expired":
    case "checkout.session.async_payment_failed": {
      const session = await resolveObject(evt, type);
      await ddb.send(new UpdateCommand({
        TableName: TABLE,
        Key: { pk: `SESSION#${session.id}` },
        UpdateExpression: "SET #s = :s, failedAt = :t, failureReason = :r",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":s": type === "checkout.session.expired" ? "expired" : "failed",
          ":t": new Date().toISOString(),
          ":r": evt.type,
        },
      }));
      break;
    }
    case "invoice.paid": {
      const inv = await resolveObject(evt, type);
      const ctx = await resolveDonorContext(inv, "invoice");
      const isInitialSubscriptionInvoice = inv.billing_reason === "subscription_create";
      const paidAt =
        isoFromUnix(inv.status_transitions?.paid_at) ||
        isoFromUnix(inv.webhooks_delivered_at) ||
        new Date().toISOString();

      // For renewal invoices, copy the donor identity payload from the
      // Stripe Customer (populated at checkout time) so the ack Lambda
      // doesn't need to re-fetch Stripe or walk back to the SESSION row.
      const donor = inv.customer ? await resolveDonorPayload(inv.customer) : {};

      await ddb.send(new PutCommand({
        TableName: TABLE,
        Item: {
          pk: `INVOICE#${inv.id}`,
          invoiceId: inv.id,
          subscriptionId: inv.subscription || null,
          customerId: inv.customer || null,
          amountPaidCents: inv.amount_paid || null,
          currency: inv.currency || "usd",
          hostedInvoiceUrl: inv.hosted_invoice_url || null,
          periodStart: isoFromUnix(inv.period_start),
          periodEnd: isoFromUnix(inv.period_end),
          billingReason: inv.billing_reason || null,
          isInitialSubscriptionInvoice,
          status: "paid",
          createdAt: new Date().toISOString(),
          paidAt,
          donorId: ctx.donorId || null,
          donorType: ctx.donorType || null,
          contributionType: ctx.contributionType || null,
          // Full donor payload for the ack Lambda (renewals only — the
          // initial invoice shares the SESSION ack).
          legalDonorName: donor.legalName || null,
          contactName: donor.contactName || null,
          receiptEmail: donor.receiptEmail || null,
          mailingAddress: donor.mailingAddress || null,
          // Initial sub-create invoice shares the SESSION ack; renewals
          // get their own PDF.
          acknowledgmentStatus: isInitialSubscriptionInvoice ? "same_as_session" : "pending_issue",
        },
      }));
      // Only renewals go into the ack queue — initial invoices are
      // acknowledged on the SESSION record.
      if (!isInitialSubscriptionInvoice) {
        await enqueueAck({ pk: `INVOICE#${inv.id}` });
      }
      break;
    }
    case "invoice.payment_failed": {
      const inv = await resolveObject(evt, type);
      const ctx = await resolveDonorContext(inv, "invoice");
      await ddb.send(new PutCommand({
        TableName: TABLE,
        Item: {
          pk: `INVOICE#${inv.id}`,
          invoiceId: inv.id,
          subscriptionId: inv.subscription || null,
          customerId: inv.customer || null,
          amountDueCents: inv.amount_due || null,
          currency: inv.currency || "usd",
          hostedInvoiceUrl: inv.hosted_invoice_url || null,
          billingReason: inv.billing_reason || null,
          status: "payment_failed",
          attemptCount: inv.attempt_count || null,
          nextPaymentAttempt: isoFromUnix(inv.next_payment_attempt),
          createdAt: new Date().toISOString(),
          donorId: ctx.donorId || null,
          donorType: ctx.donorType || null,
          contributionType: ctx.contributionType || null,
        },
      }));
      break;
    }
    case "customer.subscription.deleted":
    case "customer.subscription.updated": {
      const sub = await resolveObject(evt, type);
      const ctx = await resolveDonorContext(sub, "subscription");
      if (sub.id) {
        await ddb.send(new UpdateCommand({
          TableName: TABLE,
          Key: { pk: `SUBSCRIPTION#${sub.id}` },
          UpdateExpression: `
            SET subscriptionId = :id,
                subStatus = :s,
                customerId = :c,
                updatedAt = :t,
                cancelAt = :ca,
                canceledAt = :cat,
                currentPeriodEnd = :cpe,
                donorId = if_not_exists(donorId, :did),
                donorType = if_not_exists(donorType, :dt),
                contributionType = if_not_exists(contributionType, :ct)
          `,
          ExpressionAttributeValues: {
            ":id": sub.id,
            ":s": sub.status,
            ":c": sub.customer || null,
            ":t": new Date().toISOString(),
            ":ca": isoFromUnix(sub.cancel_at),
            ":cat": isoFromUnix(sub.canceled_at),
            ":cpe": isoFromUnix(sub.current_period_end),
            ":did": ctx.donorId || `anon:sub:${sub.id}`,
            ":dt": ctx.donorType || "individual",
            ":ct": ctx.contributionType || "charitable_donation",
          },
        }));
      }
      break;
    }
    case "charge.refunded": {
      const charge = await resolveObject(evt, type);
      const ctx = await resolveDonorContext(charge, "charge");
      await ddb.send(new UpdateCommand({
        TableName: TABLE,
        Key: { pk: `CHARGE#${charge.id}` },
        UpdateExpression: `
          SET refundedAt = :t,
              paidAt = if_not_exists(paidAt, :pt),
              amountRefundedCents = :a,
              chargeId = :c,
              #s = :st,
              paymentIntentId = :pi,
              donorId = if_not_exists(donorId, :did),
              donorType = if_not_exists(donorType, :dt),
              contributionType = if_not_exists(contributionType, :ct)
        `,
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":t": new Date().toISOString(),
          // Place refund in the donor timeline next to the original payment.
          ":pt": isoFromUnix(charge.created) || new Date().toISOString(),
          ":a": charge.amount_refunded,
          ":c": charge.id,
          ":st": charge.refunded ? "refunded" : "partial_refund",
          ":pi": charge.payment_intent || null,
          ":did": ctx.donorId || `anon:charge:${charge.id}`,
          ":dt": ctx.donorType || "individual",
          ":ct": ctx.contributionType || "charitable_donation",
        },
      }));
      break;
    }
    default:
      console.log("event_ignored", { type: evt.type, id: evt.id });
  }
}

/**
 * Fetch Stripe Customer and extract the donor payload for PDF
 * acknowledgment. Customer was populated at checkout time with legal name,
 * email, address, plus BSUSA-specific metadata (donor_id, legal_name,
 * contact_name, ein). Safe to call even when ACK_QUEUE_URL is unset — the
 * returned shape is what the ack Lambda expects to read off the record.
 */
async function resolveDonorPayload(customerId) {
  try {
    const s = await stripe();
    const cust = await s.customers.retrieve(customerId);
    if (!cust || cust.deleted) return {};
    const addr = cust.address || {};
    const md = cust.metadata || {};
    return {
      legalName: md.legal_name || cust.name || "",
      contactName: md.contact_name || "",
      receiptEmail: cust.email || "",
      mailingAddress: (addr.line1 || addr.postal_code) ? {
        line1: addr.line1 || "",
        line2: addr.line2 || undefined,
        city: addr.city || "",
        state: addr.state || "",
        postalCode: addr.postal_code || "",
        country: addr.country || "US",
      } : null,
    };
  } catch (err) {
    console.error("resolve_donor_payload_failed", { customerId, err: err?.message });
    return {};
  }
}

/**
 * Enqueue an acknowledgment job onto the SQS queue. No-op when the queue
 * URL isn't configured (e.g. in a fallback deploy of just the Stripe stack
 * without the PR B additions yet). The ack Lambda will reserve + email
 * idempotently when it picks up the message.
 */
async function enqueueAck(payload) {
  if (!sqs || !ACK_QUEUE_URL) {
    console.log("ack_queue_not_configured", payload);
    return;
  }
  try {
    await sqs.send(new SendMessageCommand({
      QueueUrl: ACK_QUEUE_URL,
      MessageBody: JSON.stringify(payload),
    }));
  } catch (err) {
    // Do NOT throw — webhook settlement already succeeded; a failed enqueue
    // becomes operator-visible via the acknowledgmentStatus staying at
    // pending_issue beyond the expected window.
    console.error("ack_enqueue_failed_nonfatal", { ...payload, err: err?.message });
  }
}
