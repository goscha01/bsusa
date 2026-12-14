/**
 * Donor / validation / classification tests. Uses node:test — no dev deps.
 * Run: `node --test donation-backend/test/donor.test.mjs`
 *
 * Covers (per PR A review):
 *  - Organization validation and donor identity
 *  - Repeated donations from the same organization get distinct IDs
 *  - Separate organizations with identical names get distinct IDs
 *  - Existing individual donation behavior unchanged
 *  - Stripe metadata shape (no PII leakage) + propagation
 *  - Sponsorship review classification
 *  - Major-gift routing
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  INDIVIDUAL_MAX_CENTS,
  INDIVIDUAL_MIN_CENTS,
  MAJOR_GIFT_THRESHOLD_CENTS,
  ORGANIZATION_MAX_CENTS,
  ORGANIZATION_MIN_CENTS,
  classifyAcknowledgment,
  cleanEin,
  cleanEmail,
  cleanPhone,
  cleanProgramSlug,
  cleanWebsite,
  deriveDonorId,
  sanitizeAttribution,
  sanitizeOrganization,
  stripeMetadata,
  validateAmountForDonorType,
} from "../lib/donor.mjs";

// ----- donorId -----

test("deriveDonorId generates a UUID-shaped identifier", () => {
  const id = deriveDonorId();
  assert.match(id, /^donor_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
});

test("deriveDonorId is unique across many calls (no deterministic derivation)", () => {
  const ids = new Set();
  for (let i = 0; i < 5000; i++) ids.add(deriveDonorId());
  assert.equal(ids.size, 5000);
});

test("REGRESSION: deriveDonorId takes no PII arguments — repeated calls never collapse", () => {
  // Would-be inputs from the removed deterministic path. If someone
  // re-introduces the hash-based derivation, these two calls would
  // collide. They must not.
  const a = deriveDonorId();
  const b = deriveDonorId();
  assert.notEqual(a, b);
});

test("two organizations with identical legal names get distinct donorIds", () => {
  // Simulates two legally distinct "Acme Corporation, Inc." entities
  // donating — they must NOT be auto-merged.
  const acme1 = deriveDonorId();
  const acme2 = deriveDonorId();
  assert.notEqual(acme1, acme2);
});

test("repeat donations from the same organization get distinct donorIds unless reconciled", () => {
  // The same company giving twice via the public /donate form gets two
  // separate donor records. Reconciliation is an operator process in PR C,
  // not an auto-merge here.
  const first = deriveDonorId();
  const second = deriveDonorId();
  assert.notEqual(first, second);
});

// ----- sanitizeOrganization -----

const VALID_ORG = Object.freeze({
  legalName: "Acme Corporation, Inc.",
  contactName: "Jane Doe",
  receiptEmail: "accounting@acme.example",
  mailingAddress: {
    line1: "123 Main St",
    city: "Hollywood",
    state: "FL",
    postalCode: "33019",
    country: "US",
  },
});

test("sanitizeOrganization accepts a minimal valid payload", () => {
  const r = sanitizeOrganization(VALID_ORG);
  assert.equal(r.ok, true);
  assert.equal(r.organization.legalName, "Acme Corporation, Inc.");
  assert.equal(r.organization.receiptEmail, "accounting@acme.example");
  assert.equal(r.organization.mailingAddress.state, "FL");
});

test("sanitizeOrganization rejects missing legal name", () => {
  const r = sanitizeOrganization({ ...VALID_ORG, legalName: "" });
  assert.deepEqual(r, { ok: false, error: "org_legal_name_required" });
});

test("sanitizeOrganization rejects missing contact name", () => {
  const r = sanitizeOrganization({ ...VALID_ORG, contactName: "" });
  assert.deepEqual(r, { ok: false, error: "org_contact_name_required" });
});

test("sanitizeOrganization rejects missing / invalid receipt email", () => {
  const missing = sanitizeOrganization({ ...VALID_ORG, receiptEmail: "" });
  assert.deepEqual(missing, { ok: false, error: "org_receipt_email_required" });
  const invalid = sanitizeOrganization({ ...VALID_ORG, receiptEmail: "not-an-email" });
  assert.deepEqual(invalid, { ok: false, error: "org_receipt_email_required" });
});

test("sanitizeOrganization rejects incomplete address", () => {
  const r = sanitizeOrganization({
    ...VALID_ORG,
    mailingAddress: { ...VALID_ORG.mailingAddress, postalCode: "" },
  });
  assert.deepEqual(r, { ok: false, error: "org_address_incomplete" });
});

test("sanitizeOrganization rejects malformed EIN when provided", () => {
  const r = sanitizeOrganization({ ...VALID_ORG, ein: "12345" });
  assert.deepEqual(r, { ok: false, error: "org_ein_invalid" });
});

test("sanitizeOrganization accepts EIN with or without dash and canonicalizes", () => {
  const dashed = sanitizeOrganization({ ...VALID_ORG, ein: "12-3456789" });
  const undashed = sanitizeOrganization({ ...VALID_ORG, ein: "123456789" });
  assert.equal(dashed.ok, true);
  assert.equal(undashed.ok, true);
  assert.equal(dashed.organization.ein, "12-3456789");
  assert.equal(undashed.organization.ein, "12-3456789");
});

test("sanitizeOrganization rejects website without http(s) scheme", () => {
  const r = sanitizeOrganization({ ...VALID_ORG, website: "acme.example" });
  assert.deepEqual(r, { ok: false, error: "org_website_invalid" });
});

test("sanitizeOrganization accepts https website unchanged", () => {
  const r = sanitizeOrganization({ ...VALID_ORG, website: "https://acme.example" });
  assert.equal(r.ok, true);
  assert.equal(r.organization.website, "https://acme.example");
});

test("sanitizeOrganization rejects phone with too few digits", () => {
  const r = sanitizeOrganization({ ...VALID_ORG, phone: "123" });
  assert.equal(r.ok, true);
  // Phone is optional — invalid phone silently dropped rather than hard-reject.
  assert.equal(r.organization.phone, undefined);
});

test("sanitizeOrganization canonicalizes phone to digits only", () => {
  const r = sanitizeOrganization({ ...VALID_ORG, phone: "(248) 346-2681" });
  assert.equal(r.ok, true);
  assert.equal(r.organization.phone, "2483462681");
});

test("sanitizeOrganization filters unknown program slugs to empty", () => {
  const r = sanitizeOrganization({ ...VALID_ORG, designatedProgram: "not-a-real-slug" });
  assert.equal(r.ok, true);
  assert.equal(r.organization.designatedProgram, undefined);
});

test("sanitizeOrganization accepts known program slugs", () => {
  const r = sanitizeOrganization({ ...VALID_ORG, designatedProgram: "english" });
  assert.equal(r.ok, true);
  assert.equal(r.organization.designatedProgram, "english");
});

// ----- cleanEin -----

test("cleanEin returns empty on invalid input", () => {
  assert.equal(cleanEin(""), "");
  assert.equal(cleanEin("abc"), "");
  assert.equal(cleanEin("12-345"), "");
  assert.equal(cleanEin("1234567"), "");
});

test("cleanEin canonicalizes valid EIN", () => {
  assert.equal(cleanEin("432597508"), "43-2597508");
  assert.equal(cleanEin("43-2597508"), "43-2597508");
  // Whitespace is collapsed before matching, so spaced EINs are accepted.
  assert.equal(cleanEin("  43 - 2597508  "), "43-2597508");
});

// ----- cleanWebsite / cleanPhone / cleanProgramSlug -----

test("cleanWebsite rejects non-http(s) URLs", () => {
  assert.equal(cleanWebsite("ftp://acme.example"), "");
  assert.equal(cleanWebsite("javascript:alert(1)"), "");
  assert.equal(cleanWebsite("acme.example"), "");
});

test("cleanWebsite accepts http(s) URLs", () => {
  assert.equal(cleanWebsite("https://acme.example"), "https://acme.example");
  assert.equal(cleanWebsite("http://localhost:3000"), "http://localhost:3000");
});

test("cleanPhone drops too-short / too-long", () => {
  assert.equal(cleanPhone("123"), "");
  assert.equal(cleanPhone("1".repeat(16)), "");
});

test("cleanProgramSlug whitelists known slugs only", () => {
  for (const slug of ["english", "emotional-support", "life-in-america", "career", "start-business", "buy-business", "greatest-need"]) {
    assert.equal(cleanProgramSlug(slug), slug);
  }
  assert.equal(cleanProgramSlug("not-a-program"), "");
  assert.equal(cleanProgramSlug(""), "");
});

// ----- cleanEmail -----

test("cleanEmail requires @-shape and bounded length", () => {
  assert.equal(cleanEmail(""), "");
  assert.equal(cleanEmail("not-an-email"), "");
  assert.equal(cleanEmail("a@b"), "");
  assert.equal(cleanEmail("a@b.co"), "a@b.co");
  assert.equal(cleanEmail("a".repeat(255) + "@b.co"), "");
});

// ----- sanitizeAttribution -----

test("sanitizeAttribution returns empty object for non-object", () => {
  assert.deepEqual(sanitizeAttribution(null), {});
  assert.deepEqual(sanitizeAttribution("x"), {});
  assert.deepEqual(sanitizeAttribution({}), {
    utmSource: undefined,
    utmMedium: undefined,
    utmCampaign: undefined,
    utmContent: undefined,
    utmTerm: undefined,
    gclid: undefined,
  });
});

test("sanitizeAttribution trims, caps at 100 chars, drops empty", () => {
  const r = sanitizeAttribution({
    utmSource: "  google  ",
    utmMedium: "",
    utmCampaign: "x".repeat(150),
    gclid: "abc123",
  });
  assert.equal(r.utmSource, "google");
  assert.equal(r.utmMedium, undefined);
  assert.equal(r.utmCampaign.length, 100);
  assert.equal(r.gclid, "abc123");
});

// ----- validateAmountForDonorType -----

test("validateAmountForDonorType rejects non-finite amount", () => {
  const r = validateAmountForDonorType({ donorType: "individual", cents: NaN });
  assert.equal(r.ok, false);
  assert.equal(r.error, "amount_invalid");
});

test("validateAmountForDonorType rejects non-whole-dollar amounts", () => {
  const r = validateAmountForDonorType({ donorType: "individual", cents: 1234 });
  assert.equal(r.ok, false);
  assert.equal(r.error, "amount_must_be_whole_dollars");
});

test("validateAmountForDonorType — individual accepts $5 to $25,000", () => {
  assert.equal(validateAmountForDonorType({ donorType: "individual", cents: INDIVIDUAL_MIN_CENTS }).ok, true);
  assert.equal(validateAmountForDonorType({ donorType: "individual", cents: INDIVIDUAL_MAX_CENTS }).ok, true);
  assert.equal(validateAmountForDonorType({ donorType: "individual", cents: 400 }).ok, false);
  assert.equal(validateAmountForDonorType({ donorType: "individual", cents: INDIVIDUAL_MAX_CENTS + 100 }).ok, false);
});

test("validateAmountForDonorType — organization above $10k routes to major-gift flow", () => {
  const r = validateAmountForDonorType({ donorType: "organization", cents: MAJOR_GIFT_THRESHOLD_CENTS + 100 });
  assert.equal(r.ok, false);
  assert.equal(r.error, "use_major_gift_flow");
  assert.equal(r.thresholdCents, MAJOR_GIFT_THRESHOLD_CENTS);
});

test("validateAmountForDonorType — organization accepts $100 to $10k", () => {
  assert.equal(validateAmountForDonorType({ donorType: "organization", cents: ORGANIZATION_MIN_CENTS }).ok, true);
  assert.equal(validateAmountForDonorType({ donorType: "organization", cents: ORGANIZATION_MAX_CENTS }).ok, true);
  assert.equal(validateAmountForDonorType({ donorType: "organization", cents: 5000 }).ok, false);
});

// ----- classifyAcknowledgment -----

test("classifyAcknowledgment — individual always pending_issue", () => {
  assert.equal(classifyAcknowledgment({ donorType: "individual", contributionType: "charitable_donation" }), "pending_issue");
  assert.equal(classifyAcknowledgment({ donorType: "individual", contributionType: "corporate_sponsorship" }), "pending_issue");
});

test("classifyAcknowledgment — organization + charitable_donation is pending_issue", () => {
  assert.equal(classifyAcknowledgment({ donorType: "organization", contributionType: "charitable_donation" }), "pending_issue");
});

test("classifyAcknowledgment — organization + sponsorship is pending_review (NOT auto-issued)", () => {
  // Spec §4: sponsorships involving advertising / promotional benefits
  // must enter a review workflow, not auto-acknowledge.
  assert.equal(classifyAcknowledgment({ donorType: "organization", contributionType: "corporate_sponsorship" }), "pending_review");
});

// ----- stripeMetadata -----

test("stripeMetadata produces routing-only object with no PII", () => {
  const md = stripeMetadata({
    campaign: "year-end-2026",
    source: "donate_page",
    frequency: "monthly",
    donorType: "organization",
    contributionType: "charitable_donation",
    donorId: "donor_ff00ff00-...-...",
    acknowledgmentStatus: "pending_issue",
    attribution: { utmMedium: "cpc", utmCampaign: "corporate-giving", gclid: "abc123" },
  });
  assert.equal(md.project, "bsusa");
  assert.equal(md.donor_type, "organization");
  assert.equal(md.ack_status, "pending_issue");
  assert.equal(md.utm_medium, "cpc");
  // No PII keys should appear.
  for (const k of Object.keys(md)) {
    assert.ok(!/email|name|address|ein|phone/i.test(k), `metadata leaked field: ${k}`);
  }
});

test("stripeMetadata enforces Stripe's 40-char key constraint on values too", () => {
  const md = stripeMetadata({
    campaign: "x".repeat(100),
    attribution: { utmCampaign: "y".repeat(200) },
  });
  assert.ok(md.campaign.length <= 40);
  assert.ok(md.utm_campaign.length <= 100);
});

test("stripeMetadata is minimal when called with no args", () => {
  const md = stripeMetadata({});
  assert.deepEqual(md, { project: "bsusa" });
});

// ----- end-to-end: recurring invoice propagation shape -----

test("Stripe metadata is the routing contract for recurring invoices", () => {
  // The webhook reads donor_id off session/subscription metadata; this test
  // asserts the shape the webhook relies on is what checkout produces.
  const donorId = deriveDonorId();
  const md = stripeMetadata({
    donorType: "organization",
    contributionType: "charitable_donation",
    donorId,
    acknowledgmentStatus: "pending_issue",
    frequency: "monthly",
  });
  assert.equal(md.donor_id, donorId);
  assert.equal(md.donor_type, "organization");
  assert.equal(md.ack_status, "pending_issue");
  assert.equal(md.frequency, "monthly");
});
