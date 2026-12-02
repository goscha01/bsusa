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

  // Idempotency — reject duplicate deliveries of the same event.id.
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
      return { statusCode: 200, body: "duplicate_event_acknowledged" };
    }
    console.error("ddb_put_event_failed", { eventId: evt.id, err: err?.message });
    // If DDB is down, let Stripe retry.
    return { statusCode: 500, body: "idempotency_store_unavailable" };
  }

  try {
    await process(evt);
  } catch (err) {
    console.error("event_processing_failed", { eventId: evt.id, type: evt.type, err: err?.message });
    // Returning 500 tells Stripe to retry; event marker in DDB keeps the retry idempotent.
    return { statusCode: 500, body: "processing_failed" };
  }

  return { statusCode: 200, body: "ok" };
}

async function process(evt) {
  switch (evt.type) {
    case "checkout.session.completed": {
      const session = evt.data.object;
      await ddb.send(new UpdateCommand({
        TableName: TABLE,
        Key: { pk: `SESSION#${session.id}` },
        UpdateExpression: "SET #s = :s, completedAt = :t, amountReceivedCents = :a, donorEmail = :e, stripeCustomerId = :c, stripeSubscriptionId = :sub, paymentStatus = :ps",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":s": "completed",
          ":t": new Date().toISOString(),
          ":a": session.amount_total ?? null,
          ":e": session.customer_details?.email || session.customer_email || null,
          ":c": session.customer || null,
          ":sub": session.subscription || null,
          ":ps": session.payment_status || null,
        },
      }));
      break;
    }
    case "checkout.session.expired":
    case "checkout.session.async_payment_failed": {
      const session = evt.data.object;
      await ddb.send(new UpdateCommand({
        TableName: TABLE,
        Key: { pk: `SESSION#${session.id}` },
        UpdateExpression: "SET #s = :s, failedAt = :t, failureReason = :r",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":s": evt.type === "checkout.session.expired" ? "expired" : "failed",
          ":t": new Date().toISOString(),
          ":r": evt.type,
        },
      }));
      break;
    }
    case "invoice.paid": {
      const inv = evt.data.object;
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
          status: "paid",
          createdAt: new Date().toISOString(),
        },
      }));
      break;
    }
    case "customer.subscription.deleted":
    case "customer.subscription.updated": {
      const sub = evt.data.object;
      if (sub.id) {
        await ddb.send(new UpdateCommand({
          TableName: TABLE,
          Key: { pk: `SUBSCRIPTION#${sub.id}` },
          UpdateExpression: "SET subscriptionId = :id, subStatus = :s, customerId = :c, updatedAt = :t, cancelAt = :ca",
          ExpressionAttributeValues: {
            ":id": sub.id,
            ":s": sub.status,
            ":c": sub.customer || null,
            ":t": new Date().toISOString(),
            ":ca": sub.canceled_at ? new Date(sub.canceled_at * 1000).toISOString() : null,
          },
        }));
      }
      break;
    }
    case "charge.refunded": {
      const charge = evt.data.object;
      await ddb.send(new UpdateCommand({
        TableName: TABLE,
        Key: { pk: `CHARGE#${charge.id}` },
        UpdateExpression: "SET refundedAt = :t, amountRefundedCents = :a, chargeId = :c, status = :s",
        ExpressionAttributeValues: {
          ":t": new Date().toISOString(),
          ":a": charge.amount_refunded,
          ":c": charge.id,
          ":s": "refunded",
        },
      }));
      break;
    }
    default:
      // Many event types we don't need; the idempotency marker already acknowledges them.
      console.log("event_ignored", { type: evt.type, id: evt.id });
  }
}
