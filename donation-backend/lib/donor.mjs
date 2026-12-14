/**
 * Donor-side helpers shared by checkout.mjs and webhook.mjs.
 *
 * - validation / normalization of organization-donor fields
 * - donorId generation (persistent, random — NEVER derived from PII)
 * - amount-band validation per donor type
 * - acknowledgment classification
 * - Stripe metadata shape used to route follow-up events
 *
 * Kept server-side authoritative: every value from the browser is
 * re-sanitized here. Frontend has its own copy for UX in lib/donation.ts.
 *
 * ## Donor identity model (post-review correction)
 *
 * donorId is a random UUID generated at checkout time. Two organizations
 * with identical legal names get DIFFERENT donorIds — no auto-merge by
 * hashed name or email. Two donations from the same real donor also get
 * different donorIds unless an operator manually reconciles them, OR the
 * second donation reuses a verified Stripe Customer (subscription renewal,
 * for example — the subscription carries metadata.donor_id across all its
 * invoices and refunds, so a recurring donor's record chain is linked).
 *
 * Why: name-hash merging conflates legally distinct entities (two "Acme
 * Corp" entities) and email-hash merging conflates individuals who happen
 * to share an email address with some prior donor. Both are correctness
 * failures that would misrepresent who gave what. The donor-index GSI is
 * still useful: it groups all events (payment + refund + renewal) that
 * belong to the same payment stream via Stripe's verified relationships.
 */

import { randomUUID } from "node:crypto";

export const MAJOR_GIFT_THRESHOLD_CENTS = 1_000_000; // $10,000
export const INDIVIDUAL_MIN_CENTS = 500;
export const INDIVIDUAL_MAX_CENTS = 2_500_000;
export const ORGANIZATION_MIN_CENTS = 10_000;
export const ORGANIZATION_MAX_CENTS = 1_000_000;

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EIN_RE = /^\d{2}-?\d{7}$/;
const URL_RE = /^https?:\/\/[^\s]{3,}$/i;
const PROGRAM_SLUGS = new Set([
  "english",
  "emotional-support",
  "life-in-america",
  "career",
  "start-business",
  "buy-business",
  "greatest-need",
]);

export function str(v, max) {
  if (typeof v !== "string") return "";
  const s = v.trim();
  return s.length > max ? s.slice(0, max) : s;
}

export function cleanEmail(input) {
  if (typeof input !== "string") return "";
  const s = input.trim();
  if (s.length < 5 || s.length > 254) return "";
  if (!EMAIL_RE.test(s)) return "";
  return s;
}

export function cleanEin(input) {
  if (typeof input !== "string") return "";
  const s = input.trim().replace(/\s+/g, "");
  if (!EIN_RE.test(s)) return "";
  const digits = s.replace("-", "");
  return `${digits.slice(0, 2)}-${digits.slice(2)}`;
}

export function cleanWebsite(input) {
  if (typeof input !== "string") return "";
  const s = input.trim();
  if (!URL_RE.test(s) || s.length > 200) return "";
  return s;
}

export function cleanPhone(input) {
  if (typeof input !== "string") return "";
  const digits = input.replace(/[^\d]/g, "");
  if (digits.length < 7 || digits.length > 15) return "";
  return digits;
}

export function cleanProgramSlug(input) {
  if (typeof input !== "string") return "";
  const s = input.trim().toLowerCase();
  return PROGRAM_SLUGS.has(s) ? s : "";
}

/**
 * Validate + normalize an organization-details payload. Returns either
 *   { ok: true, organization: { … } }   or   { ok: false, error: "code" }.
 */
export function sanitizeOrganization(raw) {
  if (!raw || typeof raw !== "object") return { ok: false, error: "org_required" };

  const legalName = str(raw.legalName, 200);
  const contactName = str(raw.contactName, 120);
  const receiptEmail = cleanEmail(raw.receiptEmail);
  if (!legalName) return { ok: false, error: "org_legal_name_required" };
  if (!contactName) return { ok: false, error: "org_contact_name_required" };
  if (!receiptEmail) return { ok: false, error: "org_receipt_email_required" };

  const addr = raw.mailingAddress;
  if (!addr || typeof addr !== "object") return { ok: false, error: "org_address_required" };
  const line1 = str(addr.line1, 120);
  const line2 = str(addr.line2, 120);
  const city = str(addr.city, 80);
  const state = str(addr.state, 40);
  const postalCode = str(addr.postalCode, 20);
  const country = str(addr.country, 2) || "US";
  if (!line1 || !city || !state || !postalCode) {
    return { ok: false, error: "org_address_incomplete" };
  }

  const website = cleanWebsite(raw.website);
  const ein = cleanEin(raw.ein);
  const phone = cleanPhone(raw.phone);
  const designatedProgram = cleanProgramSlug(raw.designatedProgram);
  const poReference = str(raw.poReference, 80);

  if (typeof raw.website === "string" && raw.website.trim() && !website) {
    return { ok: false, error: "org_website_invalid" };
  }
  if (typeof raw.ein === "string" && raw.ein.trim() && !ein) {
    return { ok: false, error: "org_ein_invalid" };
  }

  return {
    ok: true,
    organization: {
      legalName,
      contactName,
      receiptEmail,
      mailingAddress: {
        line1,
        line2: line2 || undefined,
        city,
        state,
        postalCode,
        country,
      },
      website: website || undefined,
      ein: ein || undefined,
      phone: phone || undefined,
      designatedProgram: designatedProgram || undefined,
      poReference: poReference || undefined,
    },
  };
}

export function sanitizeAttribution(raw) {
  if (!raw || typeof raw !== "object") return {};
  const pick = (k) => {
    const v = raw[k];
    if (typeof v !== "string") return undefined;
    const s = v.trim();
    if (!s) return undefined;
    return s.slice(0, 100);
  };
  return {
    utmSource: pick("utmSource"),
    utmMedium: pick("utmMedium"),
    utmCampaign: pick("utmCampaign"),
    utmContent: pick("utmContent"),
    utmTerm: pick("utmTerm"),
    gclid: pick("gclid"),
  };
}

/**
 * Generate a random, persistent donor identifier. NO derivation from PII,
 * legal name, email, or any other donor-controllable input.
 *
 * Repeat contributions are linked through verified Stripe relationships
 * (customer ID on subscriptions / refunds) — not by matching names or
 * email addresses.
 */
export function deriveDonorId() {
  return `donor_${randomUUID()}`;
}

/**
 * Pure helper: given a donor type + cents amount, decide whether to accept
 * the amount, redirect to the major-gift inquiry, or reject out of range.
 *
 * Returns { ok: true } on acceptance or { ok: false, error, min, max, thresholdCents }.
 */
export function validateAmountForDonorType({ donorType, cents }) {
  if (!Number.isFinite(cents)) return { ok: false, error: "amount_invalid" };
  if (cents % 100 !== 0) return { ok: false, error: "amount_must_be_whole_dollars" };

  if (donorType === "organization") {
    if (cents > MAJOR_GIFT_THRESHOLD_CENTS) {
      return { ok: false, error: "use_major_gift_flow", thresholdCents: MAJOR_GIFT_THRESHOLD_CENTS };
    }
    if (cents < ORGANIZATION_MIN_CENTS || cents > ORGANIZATION_MAX_CENTS) {
      return { ok: false, error: "amount_out_of_range", min: ORGANIZATION_MIN_CENTS, max: ORGANIZATION_MAX_CENTS };
    }
  } else {
    if (cents < INDIVIDUAL_MIN_CENTS || cents > INDIVIDUAL_MAX_CENTS) {
      return { ok: false, error: "amount_out_of_range", min: INDIVIDUAL_MIN_CENTS, max: INDIVIDUAL_MAX_CENTS };
    }
  }
  return { ok: true };
}

/**
 * Pure helper: given donor + contribution classification, decide which
 * acknowledgment lane the record enters.
 *
 *  - pending_issue : eligible for the automated no-goods-or-services ack (PR B).
 *  - pending_review: sponsorship involving benefits — staff review required.
 */
export function classifyAcknowledgment({ donorType, contributionType }) {
  if (donorType === "individual") return "pending_issue";
  if (contributionType === "charitable_donation") return "pending_issue";
  return "pending_review";
}

/**
 * Compact Stripe-metadata object. Stripe caps: 50 keys, 500 chars each, keys
 * ≤40 chars. Keep this tight — the donor record lives in DDB, not metadata.
 * Only route-info fields that downstream webhook handlers actually read.
 *
 * NO PII fields (no legal name, email, EIN, mailing address).
 */
export function stripeMetadata({ campaign, source, frequency, donorType, contributionType, donorId, acknowledgmentStatus, attribution }) {
  const m = { project: "bsusa" };
  if (campaign) m.campaign = String(campaign).slice(0, 40);
  if (source) m.source = String(source).slice(0, 40);
  if (frequency) m.frequency = frequency;
  if (donorType) m.donor_type = donorType;
  if (contributionType) m.contribution_type = contributionType;
  if (donorId) m.donor_id = donorId;
  if (acknowledgmentStatus) m.ack_status = acknowledgmentStatus;
  if (attribution?.utmMedium) m.utm_medium = String(attribution.utmMedium).slice(0, 100);
  if (attribution?.utmCampaign) m.utm_campaign = String(attribution.utmCampaign).slice(0, 100);
  if (attribution?.utmContent) m.utm_content = String(attribution.utmContent).slice(0, 100);
  if (attribution?.utmTerm) m.utm_term = String(attribution.utmTerm).slice(0, 100);
  if (attribution?.gclid) m.gclid = String(attribution.gclid).slice(0, 100);
  return m;
}
