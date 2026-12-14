/**
 * Eligibility helper tests — guards the ack Lambda against regenerating
 * PDFs or emailing sponsorship records.
 * Run: `node --test donation-backend/test/ack-eligibility.test.mjs`
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { checkEligibility } from "../acknowledgment.mjs";

test("SESSION completed charitable → eligible", () => {
  assert.deepEqual(
    checkEligibility({
      pk: "SESSION#cs_test_1",
      status: "completed",
      contributionType: "charitable_donation",
      acknowledgmentStatus: "pending_issue",
    }),
    { eligible: true },
  );
});

test("SESSION pending → not eligible, session_not_completed", () => {
  assert.deepEqual(
    checkEligibility({
      pk: "SESSION#cs_test_1",
      status: "pending",
      contributionType: "charitable_donation",
    }),
    { eligible: false, reason: "session_not_completed" },
  );
});

test("Sponsorship record is NEVER auto-acknowledged (requires_review)", () => {
  assert.deepEqual(
    checkEligibility({
      pk: "SESSION#cs_test_1",
      status: "completed",
      contributionType: "corporate_sponsorship",
      acknowledgmentStatus: "pending_review",
    }),
    { eligible: false, reason: "requires_review" },
  );
});

test("Already-issued record is a no-op (idempotency)", () => {
  assert.deepEqual(
    checkEligibility({
      pk: "SESSION#cs_test_1",
      status: "completed",
      contributionType: "charitable_donation",
      acknowledgmentStatus: "issued",
    }),
    { eligible: false, reason: "already_issued" },
  );
});

test("INVOICE paid renewal → eligible", () => {
  assert.deepEqual(
    checkEligibility({
      pk: "INVOICE#in_1",
      status: "paid",
      contributionType: "charitable_donation",
      isInitialSubscriptionInvoice: false,
    }),
    { eligible: true },
  );
});

test("INVOICE initial sub-create → duplicate_of_session_ack (not re-acknowledged)", () => {
  assert.deepEqual(
    checkEligibility({
      pk: "INVOICE#in_1",
      status: "paid",
      contributionType: "charitable_donation",
      isInitialSubscriptionInvoice: true,
    }),
    { eligible: false, reason: "duplicate_of_session_ack" },
  );
});

test("INVOICE payment_failed → invoice_not_paid", () => {
  assert.deepEqual(
    checkEligibility({
      pk: "INVOICE#in_1",
      status: "payment_failed",
      contributionType: "charitable_donation",
    }),
    { eligible: false, reason: "invoice_not_paid" },
  );
});

test("Unknown pk shape → unsupported_pk", () => {
  assert.deepEqual(
    checkEligibility({ pk: "SUBSCRIPTION#sub_1", status: "active" }),
    { eligible: false, reason: "unsupported_pk" },
  );
});

test("null record → not_found", () => {
  assert.deepEqual(checkEligibility(null), { eligible: false, reason: "not_found" });
});
