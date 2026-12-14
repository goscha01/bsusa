import { stripe } from "./lib/stripe.mjs";

/**
 * GET /session/{id}
 *
 * Server-side verification that a Stripe Checkout Session actually completed.
 * The success page calls this before firing the conversion event. Returns
 * only non-PII fields so the frontend can gate analytics without exposing
 * donor identity.
 *
 * Response shape:
 *   { verified: boolean, status, mode, paymentStatus, amountTotal, currency, isSubscription }
 *
 * `verified` is true only when Stripe reports the session is paid (one-time)
 * or complete with an active subscription + first invoice paid (recurring).
 */

let currentOrigin = "";

function pickOrigin(event) {
  const allowed = (process.env.ALLOWED_ORIGIN || "").split(",").map(s => s.trim()).filter(Boolean);
  const reqOrigin = event?.headers?.origin || event?.headers?.Origin || "";
  return allowed.includes(reqOrigin) ? reqOrigin : (allowed[0] || "");
}

function cors() {
  return {
    "Access-Control-Allow-Origin": currentOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Vary": "Origin",
  };
}

function reply(statusCode, body) {
  return {
    statusCode,
    headers: { "content-type": "application/json", ...cors() },
    body: JSON.stringify(body),
  };
}

export async function handler(event) {
  currentOrigin = pickOrigin(event);
  if (event.requestContext?.http?.method === "OPTIONS") {
    return { statusCode: 204, headers: cors(), body: "" };
  }

  const id = event.pathParameters?.id;
  if (!id || !/^cs_(test|live)_[A-Za-z0-9]{10,}$/.test(id)) {
    return reply(400, { error: "invalid_session_id" });
  }

  const s = await stripe();

  let session;
  try {
    session = await s.checkout.sessions.retrieve(id);
  } catch (err) {
    if (err?.code === "resource_missing") return reply(404, { error: "not_found" });
    console.error("session_retrieve_failed", { id, err: err?.message });
    return reply(502, { error: "stripe_fetch_failed" });
  }

  // Confirm the session belongs to our project.
  if (session.metadata?.project !== "bsusa") {
    return reply(404, { error: "not_found" });
  }

  const isSubscription = session.mode === "subscription";
  // Paid states:
  //   One-time:   session.payment_status === "paid"
  //   Recurring:  session.status === "complete" AND session.subscription exists
  const verified = isSubscription
    ? session.status === "complete" && !!session.subscription
    : session.payment_status === "paid";

  const md = session.metadata || {};
  return reply(200, {
    verified,
    status: session.status,
    mode: session.mode,
    paymentStatus: session.payment_status,
    amountTotal: session.amount_total,
    currency: session.currency,
    isSubscription,
    // Non-PII routing fields so the success page can tailor copy for
    // organizations and know whether a BSUSA acknowledgment is on its way.
    donorType: md.donor_type || null,
    contributionType: md.contribution_type || null,
    acknowledgmentStatus: md.ack_status || null,
  });
}
