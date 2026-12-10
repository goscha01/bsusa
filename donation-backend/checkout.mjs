import { stripe } from "./lib/stripe.mjs";
import { ddb, TABLE, PutCommand } from "./lib/ddb.mjs";

const MIN_CENTS = 500;
const MAX_CENTS = 2500000;
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;

let currentOrigin = "";

function pickOrigin(event) {
  const allowed = (process.env.ALLOWED_ORIGIN || "").split(",").map(s => s.trim()).filter(Boolean);
  const reqOrigin = event?.headers?.origin || event?.headers?.Origin || "";
  return allowed.includes(reqOrigin) ? reqOrigin : (allowed[0] || "");
}

function cors() {
  return {
    "Access-Control-Allow-Origin": currentOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Vary": "Origin",
  };
}

function reply(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: { "content-type": "application/json", ...cors(), ...extraHeaders },
    body: JSON.stringify(body),
  };
}

function cleanSlug(input, fallback) {
  if (typeof input !== "string") return fallback;
  const s = input.trim().toLowerCase();
  return SLUG_RE.test(s) ? s : fallback;
}

function cleanEmail(input) {
  if (typeof input !== "string") return "";
  const s = input.trim();
  if (s.length < 3 || s.length > 254) return "";
  if (!s.includes("@")) return "";
  return s;
}

export async function handler(event) {
  currentOrigin = pickOrigin(event);
  if (event.requestContext?.http?.method === "OPTIONS") {
    return { statusCode: 204, headers: cors(), body: "" };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return reply(400, { error: "invalid_json" });
  }

  const amount = Number.parseInt(payload.amount, 10);
  const frequency = payload.frequency === "monthly" ? "monthly" : "one_time";
  const email = cleanEmail(payload.email);
  const campaign = cleanSlug(payload.campaign, "general");
  const source = cleanSlug(payload.source, "donate_page");

  if (!Number.isFinite(amount) || amount < MIN_CENTS || amount > MAX_CENTS) {
    return reply(400, { error: "amount_out_of_range", min: MIN_CENTS, max: MAX_CENTS });
  }
  if (frequency === "monthly" && !email) {
    return reply(400, { error: "email_required_for_monthly" });
  }
  // Donations are whole-dollar; rejects obvious scripted probing.
  if (amount % 100 !== 0) {
    return reply(400, { error: "amount_must_be_whole_dollars" });
  }

  const s = await stripe();

  // Branding bits applied to every Checkout Session. The account-wide
  // branding (icon, logo, colors) is set via Stripe Dashboard Settings and
  // cannot be set via the API on standard accounts.
  const LOGO_URL = "https://www.betterstartusa.org/bsusa-icon-color.svg";
  const common = {
    ui_mode: "embedded",
    return_url: process.env.RETURN_URL,
    // Intentionally NOT pre-filling customer_email. Even when the donor
    // typed one in our form, passing it here trips Stripe Link's
    // "Confirm it's you" flow for anyone whose email is tied to a Link
    // profile — an unwanted detour on a donation form. Stripe will still
    // collect email in the embedded form and we'll receive it on the
    // checkout.session.completed webhook.
    submit_type: frequency === "monthly" ? undefined : "donate",
    billing_address_collection: "auto",
    allow_promotion_codes: false,
    locale: "en",
    // Card only. Excludes Link (annoying for first-time donors), Klarna /
    // Affirm / Afterpay (buy-now-pay-later is inappropriate for charitable
    // gifts), Cash App, Amazon Pay, bank debit. Apple Pay and Google Pay
    // still auto-surface as wallets riding on the card rail.
    payment_method_types: ["card"],
    metadata: { project: "bsusa", campaign, source, frequency },
    automatic_tax: { enabled: false },
    // Line-item branding + donor-facing copy.
    custom_text: {
      submit: {
        message:
          "Your gift supports adult education for immigrants and refugees. Better Start USA Foundation is a 501(c)(3) nonprofit (EIN 43-2597508); contributions are tax-deductible to the extent allowed by law.",
      },
      after_submit: {
        message:
          "A receipt will be emailed to you by Stripe. For questions, write info@betterstartusa.org.",
      },
    },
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
                name: "Monthly donation",
                description:
                  "Recurring monthly gift to Better Start USA Foundation. Cancel anytime from the receipt email.",
                images: [LOGO_URL],
              },
              unit_amount: amount,
            },
            quantity: 1,
          },
        ],
        subscription_data: {
          // This appears on each monthly invoice / receipt as the
          // subtitle under "Receipt from Better Start USA Foundation Inc".
          // IRS §170(f)(8) acknowledgment language baked in so recurring
          // donors have the tax-deductibility statement on every email.
          description:
            "Tax-deductible donation to Better Start USA Foundation, Inc. (501(c)(3), EIN 43-2597508). No goods or services provided in exchange for this contribution. IRC §170. Keep this receipt for your tax records. Questions: info@betterstartusa.org",
          metadata: { project: "bsusa", campaign, source },
        },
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
                name: "One-time donation",
                description:
                  "Supports workshops, bus passes, translation fees, and small-business filings for newcomers.",
                images: [LOGO_URL],
              },
              unit_amount: amount,
            },
            quantity: 1,
          },
        ],
        payment_intent_data: {
          // This appears on the receipt as the subtitle under "Receipt
          // from Better Start USA Foundation Inc". Includes the
          // IRS §170(f)(8) acknowledgment language ("no goods or
          // services provided") required for tax-deductible gifts.
          description:
            "Tax-deductible donation to Better Start USA Foundation, Inc. (501(c)(3), EIN 43-2597508). No goods or services provided in exchange for this contribution. IRC §170. Keep this receipt for your tax records. Questions: info@betterstartusa.org",
          statement_descriptor_suffix: "BSUSA",
          // receipt_email set here because we no longer pass customer_email
          // at the session level (avoids Link). Stripe still sends the
          // receipt to whoever the donor types in the embedded form via
          // customer_details.email on the completed session.
          receipt_email: email || undefined,
          metadata: { project: "bsusa", campaign, source },
        },
      });
    }
  } catch (err) {
    console.error("stripe_create_failed", { err: err?.message });
    return reply(502, { error: "stripe_create_failed", message: err?.message?.slice(0, 200) });
  }

  try {
    await ddb.send(new PutCommand({
      TableName: TABLE,
      Item: {
        pk: `SESSION#${session.id}`,
        sessionId: session.id,
        frequency,
        mode: frequency === "monthly" ? "subscription" : "payment",
        amountCents: amount,
        currency: "usd",
        email: email || null,
        status: "pending",
        createdAt: new Date().toISOString(),
        stripeMode: process.env.STRIPE_MODE,
        campaign,
        source,
      },
    }));
  } catch (err) {
    console.error("ddb_put_pending_failed", { sessionId: session.id, err: err?.message });
  }

  // Embedded mode returns clientSecret (not url). The frontend uses
  // @stripe/react-stripe-js's EmbeddedCheckoutProvider to render the
  // checkout iframe inline on betterstartusa.org without redirecting the donor.
  return reply(200, { clientSecret: session.client_secret, sessionId: session.id });
}
