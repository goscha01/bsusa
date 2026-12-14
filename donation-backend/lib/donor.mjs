/**
 * Donor-side helpers shared by checkout.mjs and webhook.mjs.
 *
 * - normalization + validation of organization-donor fields
 * - deterministic donorId derivation (never exposes PII)
 * - Stripe metadata shape used to route follow-up events
 *
 * Keep this frontend-shape-aware (mirror of lib/donation.ts) but server-side
 * authoritative: never trust what the browser sent — re-sanitize everything.
 */

import { createHash, randomUUID } from "node:crypto";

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
  // Canonicalize to ##-####### so later display + lookups are consistent.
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
  const out = {
    utmSource: pick("utmSource"),
    utmMedium: pick("utmMedium"),
    utmCampaign: pick("utmCampaign"),
    utmContent: pick("utmContent"),
    utmTerm: pick("utmTerm"),
    gclid: pick("gclid"),
  };
  return out;
}

/**
 * Deterministic donor identifier.
 *
 *   organization → "org:" + sha256(lowercase+collapsed legal name)[0..23]
 *   individual w/ email → "ind:" + sha256(lowercase email)[0..23]
 *   anonymous individual → "anon:" + uuid
 *
 * Two different employees paying for the same company land under the same
 * donorId (legal name is the stable anchor). Email is used for individuals
 * only. donorId is NOT PII — it's a one-way hash — and can safely appear in
 * logs and DDB indexes.
 */
export function deriveDonorId({ donorType, legalName, email }) {
  if (donorType === "organization") {
    const canonical = (legalName || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!canonical) return `anon:${randomUUID()}`;
    return `org:${createHash("sha256").update(canonical).digest("hex").slice(0, 24)}`;
  }
  const canonicalEmail = (email || "").toLowerCase().trim();
  if (!canonicalEmail) return `anon:${randomUUID()}`;
  return `ind:${createHash("sha256").update(canonicalEmail).digest("hex").slice(0, 24)}`;
}

/**
 * Compact Stripe-metadata object. Stripe caps: 50 keys, 500 chars each, keys
 * ≤40 chars. Keep this tight — the donor record lives in DDB, not metadata.
 * Only route-info fields that downstream webhook handlers actually read.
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
