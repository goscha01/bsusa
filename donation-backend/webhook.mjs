import { stripe } from "./lib/stripe.mjs";
import { getParam } from "./lib/config.mjs";
import { ddb, TABLE, PutCommand, UpdateCommand } from "./lib/ddb.mjs";

const EVENT_TTL_DAYS = 30;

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
    // Marker write failed for a transient reason; settlement succeeded, so
    // still ack to Stripe. Marker will be written on the next retry (and
    // settlement will re-run idempotently).
    console.error("ddb_put_event_marker_failed_nonfatal", { eventId: evt.id, err: err?.message });
  }

  return { statusCode: 200, body: "ok" };
}

async function resolveObject(evt, type) {
  // Snapshot payloads carry the full object inline at evt.data.object.
  // Thin (v2) payloads ship only an id in evt.related_object; fetch the
  // full object from Stripe before dispatching so the rest of settle()
  // doesn't care which style the destination was configured with.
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

async function settle(evt) {
  // Stripe's v2-namespaced destinations deliver event types prefixed with
  // "v1." (e.g. "v1.checkout.session.completed"). Classic destinations
  // deliver the unprefixed form. Normalize so a single switch handles both.
  const type = evt.type.replace(/^v1\./, "");
  switch (type) {
    case "checkout.session.completed": {
      const session = await resolveObject(evt, type);
      await ddb.send(new UpdateCommand({
        TableName: TABLE,
        Key: { pk: `SESSION#${session.id}` },
        UpdateExpression: `
          SET #s = :s,
              completedAt = :t,
              amountReceivedCents = :a,
              donorEmail = :e,
              stripeCustomerId = :c,
              stripeSubscriptionId = :sub,
              paymentStatus = :ps,
              amountRecordedInInvoice = :aii
        `,
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":s": "completed",
          ":t": new Date().toISOString(),
          ":a": session.amount_total ?? null,
          ":e": session.customer_details?.email || session.customer_email || null,
          ":c": session.customer || null,
          ":sub": session.subscription || null,
          ":ps": session.payment_status || null,
          // A6: for subscriptions the same money also lands on the first
          // invoice.paid event. Reports use this flag to avoid double-counting.
          ":aii": session.mode === "subscription",
        },
      }));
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
      // A6: billing_reason discriminator so reports can distinguish
      // "first subscription invoice" (same dollars as the SESSION record)
      // from "scheduled renewal" cycles.
      const isInitialSubscriptionInvoice = inv.billing_reason === "subscription_create";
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
          periodStart: inv.period_start ? new Date(inv.period_start * 1000).toISOString() : null,
          periodEnd: inv.period_end ? new Date(inv.period_end * 1000).toISOString() : null,
          billingReason: inv.billing_reason || null,
          isInitialSubscriptionInvoice,
          status: "paid",
          createdAt: new Date().toISOString(),
        },
      }));
      break;
    }
    case "invoice.payment_failed": {
      // A7: failed recurring payment tracked for donor communication / retry.
      const inv = await resolveObject(evt, type);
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
          nextPaymentAttempt: inv.next_payment_attempt
            ? new Date(inv.next_payment_attempt * 1000).toISOString()
            : null,
          createdAt: new Date().toISOString(),
        },
      }));
      break;
    }
    case "customer.subscription.deleted":
    case "customer.subscription.updated": {
      const sub = await resolveObject(evt, type);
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
                currentPeriodEnd = :cpe
          `,
          ExpressionAttributeValues: {
            ":id": sub.id,
            ":s": sub.status,
            ":c": sub.customer || null,
            ":t": new Date().toISOString(),
            ":ca": sub.cancel_at ? new Date(sub.cancel_at * 1000).toISOString() : null,
            ":cat": sub.canceled_at ? new Date(sub.canceled_at * 1000).toISOString() : null,
            ":cpe": sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : null,
          },
        }));
      }
      break;
    }
    case "charge.refunded": {
      const charge = await resolveObject(evt, type);
      await ddb.send(new UpdateCommand({
        TableName: TABLE,
        Key: { pk: `CHARGE#${charge.id}` },
        UpdateExpression: "SET refundedAt = :t, amountRefundedCents = :a, chargeId = :c, #s = :st, paymentIntentId = :pi",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":t": new Date().toISOString(),
          ":a": charge.amount_refunded,
          ":c": charge.id,
          ":st": charge.refunded ? "refunded" : "partial_refund",
          ":pi": charge.payment_intent || null,
        },
      }));
      break;
    }
    default:
      // Unhandled types: marker write still acknowledges so Stripe stops retrying.
      console.log("event_ignored", { type: evt.type, id: evt.id });
  }
}
