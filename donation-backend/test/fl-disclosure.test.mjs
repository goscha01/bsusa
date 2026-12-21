/**
 * Florida §496.411 disclosure — constant-parity + format tests.
 * Run: `node --test donation-backend/test/fl-disclosure.test.mjs`
 *
 * The statutory English text appears in TWO modules:
 *   - donation-backend/lib/fl-disclosure.mjs (backend — email + PDF)
 *   - components/FloridaSolicitationDisclosure.tsx (frontend — site surfaces)
 * These MUST match byte-for-byte. Any drift risks a false compliance claim
 * on one surface while another serves out-of-date wording. This test fails
 * loudly if the two constants ever diverge.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  FL_PHONE_DIGITS,
  FL_PHONE_WORDS,
  FL_STATUTORY_EN,
  FL_WEBSITE,
  flDisclosureCompact,
  flDisclosurePdfLines,
  flDisclosurePlainText,
  flRegistrationNumber,
} from "../lib/fl-disclosure.mjs";

// ----- parity with frontend constant --------------------------------------

/** Extract the FL_STATUTORY_EN string literal from the frontend TS source. */
function extractFrontendConstant() {
  const src = readFileSync(
    new URL("../../components/FloridaSolicitationDisclosure.tsx", import.meta.url),
    "utf8",
  );
  // Match: export const FL_STATUTORY_EN = '...'  (or ") across possible line wrap.
  const re = /export\s+const\s+FL_STATUTORY_EN\s*=\s*(['"])([\s\S]*?)\1\s*;/;
  const m = re.exec(src);
  if (!m) throw new Error("could not locate FL_STATUTORY_EN in frontend source");
  return m[2];
}

test("REGRESSION: FL_STATUTORY_EN matches frontend constant byte-for-byte", () => {
  const frontend = extractFrontendConstant();
  assert.equal(
    frontend,
    FL_STATUTORY_EN,
    "backend + frontend statutory text diverged — one surface will serve stale wording",
  );
});

test("FL_STATUTORY_EN contains the mandatory statutory phrases", () => {
  // Three immutable substrings from FS §496.411(1)(a):
  assert.ok(FL_STATUTORY_EN.includes("DIVISION OF CONSUMER SERVICES"));
  assert.ok(FL_STATUTORY_EN.includes("REGISTRATION DOES NOT IMPLY ENDORSEMENT"));
  // FS §496.411 requires the toll-free number *inside* the statutory sentence.
  assert.ok(FL_STATUTORY_EN.includes("CALLING TOLL-FREE (800-435-7352) WITHIN THE STATE"));
});

test("Phone + website constants are the authoritative FDACS values", () => {
  assert.equal(FL_PHONE_WORDS, "1-800-HELP-FLA");
  assert.equal(FL_PHONE_DIGITS, "1-800-435-7352");
  assert.equal(FL_WEBSITE, "www.FloridaConsumerHelp.com");
});

// ----- CH number safety ----------------------------------------------------

test("flRegistrationNumber: suppresses placeholder / pending / malformed values", () => {
  const originals = { env: process.env.FL_CH_NUMBER };
  const cases = [
    "",
    "pending",
    "PENDING",
    "CH[pending]",
    "CH",
    "CH123",            // too short — require 4+ digits
    "CH 12345",         // internal space
    "12345",            // missing CH prefix
    "foo",
  ];
  for (const v of cases) {
    process.env.FL_CH_NUMBER = v;
    assert.equal(flRegistrationNumber(), "", `expected empty for ${JSON.stringify(v)}`);
  }
  process.env.FL_CH_NUMBER = originals.env === undefined ? "" : originals.env;
});

test("flRegistrationNumber: accepts well-formed CH####+", () => {
  const original = process.env.FL_CH_NUMBER;
  process.env.FL_CH_NUMBER = "CH12345";
  assert.equal(flRegistrationNumber(), "CH12345");
  process.env.FL_CH_NUMBER = "CH123456";
  assert.equal(flRegistrationNumber(), "CH123456");
  process.env.FL_CH_NUMBER = " ch78901 ";
  assert.equal(flRegistrationNumber(), "CH78901"); // trimmed + uppercased
  process.env.FL_CH_NUMBER = original === undefined ? "" : original;
});

// ----- composed outputs ----------------------------------------------------

test("flDisclosurePlainText: multi-line block with heading + statutory + contact", () => {
  const original = process.env.FL_CH_NUMBER;
  process.env.FL_CH_NUMBER = "";
  const text = flDisclosurePlainText();
  const lines = text.split("\n");
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^Florida Charitable Solicitation Disclosure/);
  assert.ok(lines[1].includes(FL_STATUTORY_EN));
  assert.ok(lines[2].includes(FL_PHONE_WORDS));
  assert.ok(lines[2].includes(FL_PHONE_DIGITS));
  assert.ok(lines[2].includes(FL_WEBSITE));
  process.env.FL_CH_NUMBER = original === undefined ? "" : original;
});

test("flDisclosurePlainText: appends 'Florida Registration #CH…' when set", () => {
  const original = process.env.FL_CH_NUMBER;
  process.env.FL_CH_NUMBER = "CH98765";
  const text = flDisclosurePlainText();
  assert.ok(text.includes("Florida Registration #CH98765"));
  process.env.FL_CH_NUMBER = original === undefined ? "" : original;
});

test("flDisclosurePdfLines: 2-line form for PDF renderer, same safety rules", () => {
  const original = process.env.FL_CH_NUMBER;
  process.env.FL_CH_NUMBER = "pending";       // placeholder → suppressed
  const lines = flDisclosurePdfLines();
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes(FL_STATUTORY_EN));
  assert.ok(!lines[0].includes("pending"), "placeholder must not leak into PDF");
  assert.ok(!lines[0].includes("Florida Registration #"), "no registration line until real CH#");
  process.env.FL_CH_NUMBER = original === undefined ? "" : original;
});

test("flDisclosureCompact: single-line, under Stripe's 1000-char description cap", () => {
  const original = process.env.FL_CH_NUMBER;
  process.env.FL_CH_NUMBER = "CH98765";
  const compact = flDisclosureCompact();
  assert.equal(compact.split("\n").length, 1);
  assert.ok(compact.length < 1000, `compact disclosure ${compact.length} chars exceeds Stripe cap`);
  assert.ok(compact.includes(FL_STATUTORY_EN));
  assert.ok(compact.includes(FL_PHONE_WORDS));
  assert.ok(compact.includes(FL_WEBSITE));
  assert.ok(compact.includes("CH98765"));
  process.env.FL_CH_NUMBER = original === undefined ? "" : original;
});
