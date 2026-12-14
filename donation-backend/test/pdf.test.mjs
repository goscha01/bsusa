/**
 * PDF renderer + ack-reference tests.
 * Run: `node --test donation-backend/test/pdf.test.mjs`
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { PDFDocument } from "pdf-lib";
import { buildAcknowledgmentPdf, buildAckReference } from "../lib/pdf.mjs";

const SAMPLE_ACK = Object.freeze({
  donor: {
    legalName: "Acme Corporation, Inc.",
    contactName: "Jane Doe",
    mailingAddress: {
      line1: "123 Main St",
      city: "Hollywood",
      state: "FL",
      postalCode: "33019",
      country: "US",
    },
  },
  donationDate: "2026-12-14T12:00:00Z",
  amountCents: 250000,
  currency: "usd",
  contributionType: "charitable_donation",
  reference: "BSUSA-202612-abcd1234",
  paymentMethodDescription: "Credit card",
});

test("buildAcknowledgmentPdf returns a valid PDF byte array", async () => {
  const bytes = await buildAcknowledgmentPdf(SAMPLE_ACK);
  assert.ok(bytes instanceof Uint8Array);
  // PDF header magic
  const header = Buffer.from(bytes.slice(0, 5)).toString("ascii");
  assert.equal(header, "%PDF-");
  // Shouldn't be trivially small — 2kB minimum for our template
  assert.ok(bytes.length > 2000, `PDF too small: ${bytes.length} bytes`);
});

test("buildAcknowledgmentPdf refuses to render sponsorships (requires staff review)", async () => {
  await assert.rejects(
    () => buildAcknowledgmentPdf({ ...SAMPLE_ACK, contributionType: "corporate_sponsorship" }),
    /Sponsorships require staff-reviewed acknowledgment/,
  );
});

test("buildAcknowledgmentPdf produces a single-page PDF with correct metadata", async () => {
  // pdf-lib compresses page content streams so raw byte-grep isn't reliable
  // for inspecting rendered text. Verify what IS deterministic: that the
  // output loads back as a valid PDF, is exactly 1 page, and carries the
  // metadata we set via pdf.setTitle/setAuthor/setSubject. These are the
  // integrity signals we care about — if any crash, header, or structural
  // bug creeps into the renderer, these assertions catch it.
  const bytes = await buildAcknowledgmentPdf(SAMPLE_ACK);
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
  assert.match(doc.getTitle() || "", /Better Start USA Foundation/);
  assert.equal(doc.getAuthor(), "Better Start USA Foundation, Inc.");
  assert.match(doc.getSubject() || "", /BSUSA-202612-abcd1234/);
});

test("buildAcknowledgmentPdf output is content-dependent (reference change ⇒ byte change)", async () => {
  // The renderer must actually use its inputs, not produce a static PDF.
  // Reference is embedded in both content stream AND metadata; this test
  // fails loudly if someone refactors render(input) into render() by
  // accident.
  const a = await buildAcknowledgmentPdf(SAMPLE_ACK);
  const b = await buildAcknowledgmentPdf({ ...SAMPLE_ACK, reference: "BSUSA-999999-ffffffff" });
  assert.notEqual(Buffer.from(a).toString("base64"), Buffer.from(b).toString("base64"));
  const docB = await PDFDocument.load(b);
  assert.match(docB.getSubject() || "", /BSUSA-999999-ffffffff/);
});

test("buildAcknowledgmentPdf handles missing mailing address without crashing", async () => {
  const bytes = await buildAcknowledgmentPdf({
    ...SAMPLE_ACK,
    donor: { ...SAMPLE_ACK.donor, mailingAddress: null },
  });
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.length > 2000);
});

// ----- buildAckReference ----- //

test("buildAckReference uses the donation month and last 8 chars of id", () => {
  const ref = buildAckReference({
    donationDate: "2026-11-02T12:00:00Z",
    sessionId: "cs_test_a0TJWtSO12345678",
  });
  assert.equal(ref, "BSUSA-202611-12345678");
});

test("buildAckReference prefers invoice id over session id when both present", () => {
  const ref = buildAckReference({
    donationDate: "2026-12-14T00:00:00Z",
    sessionId: "cs_test_will_not_be_used",
    invoiceId: "in_INVOICEID",
  });
  assert.equal(ref, "BSUSA-202612-NVOICEID");
});

test("buildAckReference falls back cleanly with no id at all", () => {
  const ref = buildAckReference({ donationDate: "2026-12-14T00:00:00Z" });
  assert.match(ref, /^BSUSA-202612-unknown$/);
});
