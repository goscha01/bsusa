/**
 * Submissions sanitize + honeypot tests.
 * Run: `node --test submissions-backend/test/sanitize.test.mjs`
 *
 * Covers (per PR A review):
 *  - Partner inquiry with a legitimate website URL is NOT silently dropped
 *  - Spam/honeypot behavior on all three submission routes
 *  - Major-gift category is preserved + extras captured
 *  - Default category is "partnership" when not specified
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { isHoneypot, sanitize } from "../submissions.mjs";

// ----- isHoneypot ----- //

test("isHoneypot: hp field with any value triggers on any type", () => {
  for (const type of ["apply", "volunteer", "partner"]) {
    assert.equal(isHoneypot({ hp: "bot-filled" }, type), true, `hp should trigger on ${type}`);
  }
});

test("isHoneypot: empty hp field does not trigger", () => {
  assert.equal(isHoneypot({ hp: "" }, "partner"), false);
  assert.equal(isHoneypot({ hp: "   " }, "partner"), false);
  assert.equal(isHoneypot({}, "partner"), false);
});

test("isHoneypot: website field triggers on /apply + /volunteer (where it's a honeypot)", () => {
  assert.equal(isHoneypot({ website: "https://spam.example" }, "apply"), true);
  assert.equal(isHoneypot({ website: "https://spam.example" }, "volunteer"), true);
});

test("REGRESSION: isHoneypot does NOT trigger on /partner with legitimate website URL", () => {
  // Pre-existing bug fixed in PR A: partner submissions with a URL used to
  // be silently 200'd with no DynamoDB write because the handler treated
  // payload.website as a honeypot even though /partner has a real website
  // field. Narrowed to /apply + /volunteer only.
  assert.equal(isHoneypot({ website: "https://acme.example" }, "partner"), false);
  assert.equal(isHoneypot({ website: "https://acme.example", hp: "" }, "partner"), false);
});

test("isHoneypot: hp still triggers on /partner even when website is legit", () => {
  assert.equal(
    isHoneypot({ website: "https://acme.example", hp: "bot" }, "partner"),
    true
  );
});

// ----- sanitize: partner ----- //

test("sanitize partner: default category is 'partnership' when unspecified", () => {
  const r = sanitize({
    organization: "Acme Inc",
    contactName: "Jane",
    email: "jane@acme.example",
    website: "https://acme.example",
    consent: true,
  }, "partner");
  assert.equal(r.category, "partnership");
  assert.equal(r.giftAmountBand, "");
  assert.equal(r.giftPaymentMethod, "");
  assert.equal(r.giftBenefits, "");
});

test("sanitize partner: category=major-gift is preserved + extras captured", () => {
  const r = sanitize({
    organization: "Acme Inc",
    contactName: "Jane",
    email: "jane@acme.example",
    category: "major-gift",
    giftAmountBand: "$25,000–$49,999",
    giftPaymentMethod: "Wire transfer",
    giftBenefits: "Logo placement at workshop",
    consent: true,
  }, "partner");
  assert.equal(r.category, "major-gift");
  assert.equal(r.giftAmountBand, "$25,000–$49,999");
  assert.equal(r.giftPaymentMethod, "Wire transfer");
  assert.equal(r.giftBenefits, "Logo placement at workshop");
});

test("sanitize partner: unknown category values fall back to 'partnership'", () => {
  const r = sanitize({
    organization: "Acme Inc",
    contactName: "Jane",
    email: "jane@acme.example",
    category: "bogus-category",
    consent: true,
  }, "partner");
  assert.equal(r.category, "partnership");
});

test("sanitize partner: major-gift extras are dropped when category is partnership", () => {
  const r = sanitize({
    organization: "Acme Inc",
    contactName: "Jane",
    email: "jane@acme.example",
    category: "partnership",
    giftAmountBand: "$100,000 or more", // should NOT persist
    giftPaymentMethod: "Wire transfer",
    consent: true,
  }, "partner");
  assert.equal(r.category, "partnership");
  assert.equal(r.giftAmountBand, "");
  assert.equal(r.giftPaymentMethod, "");
});

test("sanitize partner: website is preserved on the record (not treated as honeypot)", () => {
  const r = sanitize({
    organization: "Acme Inc",
    contactName: "Jane",
    email: "jane@acme.example",
    website: "https://acme.example",
    consent: true,
  }, "partner");
  assert.equal(r.website, "https://acme.example");
});

// ----- sanitize: apply/volunteer unchanged ----- //

test("sanitize apply: preserves program slug intersection with answers", () => {
  const r = sanitize({
    firstName: "A",
    lastName: "B",
    email: "a@b.co",
    programs: ["english", "career", "not-a-slug"],
    programAnswers: {
      english: { level: "beginner" },
      career: { resume: true },
      emotional: { shouldNotAppear: true }, // program not selected → dropped
    },
    consentPrivacy: true,
    consentContact: true,
  }, "apply");
  assert.deepEqual(r.programs, ["english", "career"]);
  assert.ok(r.programAnswers.english);
  assert.ok(r.programAnswers.career);
  assert.equal(r.programAnswers.emotional, undefined);
});

test("sanitize volunteer: shape unchanged by PR A", () => {
  const r = sanitize({
    firstName: "A",
    lastName: "B",
    email: "a@b.co",
    interests: ["mentoring", "translation"],
    consent: true,
  }, "volunteer");
  assert.equal(r.firstName, "A");
  assert.deepEqual(r.interests, ["mentoring", "translation"]);
  assert.equal(r.consent, true);
});
