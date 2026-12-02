import { stripe } from "./lib/stripe.mjs";
import { ddb, TABLE, PutCommand } from "./lib/ddb.mjs";

const PRESETS = new Set([2500, 5000, 10000, 25000, 50000]);
const MIN_CENTS = 500;
const MAX_CENTS = 2500000;

function cors(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
  };
}

function reply(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: { "content-type": "application/json", ...cors(process.env.ALLOWED_ORIGIN), ...extraHeaders },
    body: JSON.stringify(body),
  };
}

export async function handler(event) {
  if (event.requestContext?.http?.method === "OPTIONS") {
    return { statusCode: 204, headers: cors(process.env.ALLOWED_ORIGIN), body: "" };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return reply(400, { error: "invalid_json" });
  }

  const amount = Number.parseInt(payload.amount, 10);
  const frequency = payload.frequency === "monthly" ? "monthly" : "one_time";
  const email = typeof payload.email === "string" ? payload.email.trim().slice(0, 254) : "";

  if (!Number.isFinite(amount) || amount < MIN_CENTS || amount > MAX_CENTS) {
    return reply(400, { error: "amount_out_of_range", min: MIN_CENTS, max: MAX_CENTS });
  }
  if (frequency === "monthly" && !email) {
    return reply(400, { error: "email_required_for_monthly" });
  }
  if (frequency !== "monthly" && !PRESETS.has(amount) && (amount < MIN_CENTS || amount > MAX_CENTS)) {
    return reply(400, { error: "amount_not_allowed" });
  }

  const s = await stripe();

  const common = {
    success_url: process.env.SUCCESS_URL,
    cancel_url: process.env.CANCEL_URL,
    customer_email: email || undefined,
    submit_type: frequency === "monthly" ? undefined : "donate",
    billing_address_collection: "auto",
    allow_promotion_codes: false,
    metadata: {
      project: "bsusa",
      campaign: payload.campaign || "general",
      source: payload.source || "donate_page",
    },
    automatic_tax: { enabled: false },
  };

  let session;
  try {
    if (frequency === "monthly") {
      session = await s.checkout.sessions.create({
        ...common,
        mode: "subscription",
        line_items: [
          {
            price_data: {
              currency: "usd",
              recurring: { interval: "month" },
              product_data: {
                name: "Monthly donation to Better Start USA Foundation",
                description: "Recurring monthly gift. 501(c)(3), EIN 43-2597508. Receipt sent via email.",
              },
              unit_amount: amount,
            },
            quantity: 1,
          },
        ],
      });
    } else {
      session = await s.checkout.sessions.create({
        ...common,
        mode: "payment",
        line_items: [
          {
            price_data: {
              currency: "usd",
              product_data: {
                name: "Donation to Better Start USA Foundation",
                description: "One-time gift. 501(c)(3), EIN 43-2597508. Receipt sent via email.",
              },
              unit_amount: amount,
            },
            quantity: 1,
          },
        ],
        payment_intent_data: {
          description: "BSUSA one-time donation",
          statement_descriptor_suffix: "BSUSA",
        },
      });
    }
  } catch (err) {
    return reply(502, { error: "stripe_create_failed", message: err?.message?.slice(0, 200) });
  }

  try {
    await ddb.send(new PutCommand({
      TableName: TABLE,
      Item: {
        pk: `SESSION#${session.id}`,
        sessionId: session.id,
        frequency,
        amountCents: amount,
        currency: "usd",
        email: email || null,
        status: "pending",
        createdAt: new Date().toISOString(),
        stripeMode: process.env.STRIPE_MODE,
      },
    }));
  } catch (err) {
    // Non-fatal: Stripe is the source of truth. Log and continue.
    console.error("ddb_put_pending_failed", { sessionId: session.id, err: err?.message });
  }

  return reply(200, { url: session.url, sessionId: session.id });
}
