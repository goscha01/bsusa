import { stripe } from "./lib/stripe.mjs";
import { ddb, TABLE, PutCommand } from "./lib/ddb.mjs";
import {
  classifyAcknowledgment,
  cleanEmail,
  deriveDonorId,
  sanitizeAttribution,
  sanitizeOrganization,
  str,
  stripeMetadata,
  validateAmountForDonorType,
} from "./lib/donor.mjs";
import { flDisclosureCompact } from "./lib/fl-disclosure.mjs";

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
  const donorType = payload.donorType === "organization" ? "organization" : "individual";
  const contributionTypeRaw = payload.contributionType;
  // Individuals can only ever file as charitable donors through this form.
  const contributionType =
    donorType === "organization" && contributionTypeRaw === "corporate_sponsorship"
      ? "corporate_sponsorship"
      : "charitable_donation";
  const email = cleanEmail(payload.email);
  const campaign = cleanSlug(payload.campaign, "general");
  const source = cleanSlug(payload.source, "donate_page");
  const attribution = sanitizeAttribution(payload.attribution);

  // Per-donor-type amount bands + major-gift routing — extracted to a pure
  // helper for test coverage.
  const amountCheck = validateAmountForDonorType({ donorType, cents: amount });
  if (!amountCheck.ok) return reply(400, amountCheck);

  // Monthly subscriptions always need an email; Stripe uses it to manage the
  // subscription. Orgs always need one too (that's the acknowledgment inbox).
  if ((frequency === "monthly" || donorType === "organization") && !email) {
    return reply(400, { error: "email_required" });
  }

  // Organization-donor: validate the full org payload once up front so a
  // typo in a required field is caught before we create a Stripe session.
  let organization = null;
  if (donorType === "organization") {
    const orgResult = sanitizeOrganization(payload.organization);
    if (!orgResult.ok) return reply(400, { error: orgResult.error });
    organization = orgResult.organization;
    // The org receipt email is the canonical donor email on the ack record.
    // It may differ from what Stripe collects for the payer; we store both.
    if (email !== organization.receiptEmail) {
      return reply(400, { error: "org_email_mismatch" });
    }
  }

  // Random UUID — NEVER derived from legal name or email. Repeat donations
  // from the same real donor remain legally distinct records unless an
  // operator manually reconciles them, OR they share a Stripe Customer via
  // a subscription renewal (metadata.donor_id is propagated by the webhook).
  const donorId = deriveDonorId();

  // Sponsorships involving goods/services enter a review workflow in PR B —
  // do NOT auto-issue the standard "no goods or services" ack.
  const acknowledgmentStatus = classifyAcknowledgment({ donorType, contributionType });

  const s = await stripe();

  // For organizations, create a Stripe Customer ahead of time with the legal
  // name + billing address. Stripe uses these on all invoices and the
  // customer portal, so recurring invoices surface the company name even if
  // an employee's personal card is used to pay.
  let customerId = null;
  if (organization) {
    try {
      const customer = await s.customers.create({
        name: organization.legalName,
        email: organization.receiptEmail,
        description: `Corporate donor ${donorId}`,
        address: {
          line1: organization.mailingAddress.line1,
          line2: organization.mailingAddress.line2 || undefined,
          city: organization.mailingAddress.city,
          state: organization.mailingAddress.state,
          postal_code: organization.mailingAddress.postalCode,
          country: organization.mailingAddress.country || "US",
        },
        phone: organization.phone || undefined,
        metadata: {
          project: "bsusa",
          donor_id: donorId,
          donor_type: "organization",
          contribution_type: contributionType,
          legal_name: str(organization.legalName, 500),
          contact_name: str(organization.contactName, 500),
          ein: organization.ein || "",
          designated_program: organization.designatedProgram || "",
          po_reference: organization.poReference || "",
        },
      });
      customerId = customer.id;
    } catch (err) {
      console.error("stripe_customer_create_failed", { donorId, err: err?.message });
      return reply(502, {
        error: "stripe_customer_failed",
        message: err?.message?.slice(0, 200),
      });
    }
  }

  const LOGO_URL = "https://www.betterstartusa.org/better-start-usa-logo-color.png";
  const metadata = stripeMetadata({
    campaign,
    source,
    frequency,
    donorType,
    contributionType,
    donorId,
    acknowledgmentStatus,
    attribution,
  });

  const common = {
    ui_mode: "embedded",
    return_url: process.env.RETURN_URL,
    submit_type: frequency === "monthly" ? undefined : "donate",
    billing_address_collection: "auto",
    allow_promotion_codes: false,
    locale: "en",
    payment_method_types: ["card"],
    metadata,
    automatic_tax: { enabled: false },
    customer: customerId || undefined,
    custom_text: {
      submit: {
        message:
          donorType === "organization"
            ? `This contribution will be recorded under ${organization.legalName}. An acknowledgment letter will be emailed to ${organization.receiptEmail}. Better Start USA Foundation is a 501(c)(3) nonprofit (EIN 43-2597508); tax treatment depends on applicable law and any benefits received.`
            : "Your gift supports adult education for immigrants and refugees. Better Start USA Foundation is a 501(c)(3) nonprofit (EIN 43-2597508); contributions are tax-deductible to the extent allowed by law.",
      },
      after_submit: {
        message:
          (donorType === "organization"
            ? "Your acknowledgment letter will be emailed to the address you provided. For questions, write donations@betterstartusa.org. "
            : "A receipt will be emailed to you by Stripe. For questions, write donations@betterstartusa.org. ") +
          flDisclosureCompact(),
      },
    },
  };

  const ackLanguage =
    contributionType === "charitable_donation"
      ? "Tax-deductible donation to Better Start USA Foundation, Inc. (501(c)(3), EIN 43-2597508). No goods or services provided in exchange for this contribution. IRC §170. Keep this receipt for your tax records."
      : "Corporate sponsorship to Better Start USA Foundation, Inc. (501(c)(3), EIN 43-2597508). Only the portion exceeding the fair-market value of any goods or services provided is deductible as a charitable contribution; a staff-reviewed acknowledgment letter will follow by email.";

  // FL §496.411 disclosure appended to every Stripe-rendered receipt
  // (payment_intent.description for one-time, subscription.description for
  // every recurring invoice). Compact single-line form stays under the
  // Stripe 1000-char description cap.
  const flCompact = flDisclosureCompact();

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
                name: donorType === "organization" ? "Monthly corporate donation" : "Monthly donation",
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
          description: `${ackLanguage} ${flCompact} Questions: donations@betterstartusa.org`,
          metadata,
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
                name: donorType === "organization" ? "One-time corporate donation" : "One-time donation",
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
          description: `${ackLanguage} ${flCompact} Questions: donations@betterstartusa.org`,
          statement_descriptor_suffix: "BSUSA",
          // Prefer the ack-email on orgs so the receipt lands in the inbox we
          // promised; fall back to the donor-typed email for individuals.
          receipt_email: organization?.receiptEmail || email || undefined,
          metadata,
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
        donorId,
        donorType,
        contributionType,
        acknowledgmentStatus,
        intendedAmountCents: amount, // used by webhook to verify Stripe amount
        frequency,
        mode: frequency === "monthly" ? "subscription" : "payment",
        amountCents: amount,
        currency: "usd",
        email: email || null,
        status: "pending",
        createdAt: new Date().toISOString(),
        stripeMode: process.env.STRIPE_MODE,
        stripeCustomerId: customerId,
        campaign,
        source,
        // Organization details stored on the DDB record (NOT in Stripe
        // metadata beyond the Customer object). The acknowledgment Lambda in
        // PR B reads these to build the PDF.
        legalDonorName: organization?.legalName || null,
        contactName: organization?.contactName || null,
        receiptEmail: organization?.receiptEmail || email || null,
        mailingAddress: organization?.mailingAddress || null,
        organizationWebsite: organization?.website || null,
        organizationEin: organization?.ein || null,
        organizationPhone: organization?.phone || null,
        designatedProgram: organization?.designatedProgram || null,
        poReference: organization?.poReference || null,
        attribution: Object.keys(attribution).length ? attribution : null,
      },
    }));
  } catch (err) {
    console.error("ddb_put_pending_failed", { sessionId: session.id, err: err?.message });
  }

  return reply(200, {
    clientSecret: session.client_secret,
    sessionId: session.id,
    donorId,
  });
}
