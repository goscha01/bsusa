/**
 * MIME-builder + header-encoder tests. Does NOT hit SES.
 * Run: `node --test donation-backend/test/mailer.test.mjs`
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { buildMimeMessage, encodeHeaderIfNeeded } from "../lib/mailer.mjs";

const SAMPLE = Object.freeze({
  from: "Better Start USA Foundation <donations@betterstartusa.org>",
  replyTo: "donations@betterstartusa.org",
  to: "accounting@acme.example",
  // Plain ASCII subject — Q-encoding is tested separately below.
  subject: "Donation acknowledgment - Acme Corporation",
  textBody: "Thank you for your contribution.\n\nAmount: $2500.00 USD\n",
  pdfFilename: "BSUSA-202612-abcd1234.pdf",
  pdfBytes: Buffer.from("%PDF-1.4\n(mock pdf bytes for test)\n%%EOF"),
});

test("buildMimeMessage returns a Buffer containing standard headers", () => {
  const mime = buildMimeMessage(SAMPLE);
  assert.ok(Buffer.isBuffer(mime));
  const text = mime.toString("utf8");
  assert.match(text, /^From: Better Start USA/m);
  assert.match(text, /^To: accounting@acme\.example/m);
  assert.match(text, /^Reply-To: donations@betterstartusa\.org/m);
  assert.match(text, /^Subject: Donation acknowledgment/m);
  assert.match(text, /^MIME-Version: 1\.0/m);
  assert.match(text, /^Content-Type: multipart\/mixed; boundary=/m);
});

test("buildMimeMessage includes both text body and PDF attachment", () => {
  const mime = buildMimeMessage(SAMPLE).toString("utf8");
  assert.match(mime, /Content-Type: text\/plain/);
  assert.match(mime, /Thank you for your contribution\./);
  assert.match(mime, /Content-Type: application\/pdf/);
  assert.match(mime, /Content-Disposition: attachment; filename="BSUSA-202612-abcd1234\.pdf"/);
  assert.match(mime, /Content-Transfer-Encoding: base64/);
});

test("buildMimeMessage base64-encodes the PDF body", () => {
  const mime = buildMimeMessage(SAMPLE).toString("utf8");
  const expected = Buffer.from(SAMPLE.pdfBytes).toString("base64");
  // Expected starts of PDF header after base64: "JVBERi0" (%PDF-)
  assert.ok(mime.includes(expected.slice(0, 20)), "base64'd PDF prefix should appear");
});

test("buildMimeMessage wraps base64 lines at 76 chars", () => {
  const bigPdf = Buffer.alloc(5000, "A");
  const mime = buildMimeMessage({ ...SAMPLE, pdfBytes: bigPdf }).toString("utf8");
  // Grab the attachment section after the Content-Transfer-Encoding header
  const idx = mime.indexOf("Content-Transfer-Encoding: base64");
  const tail = mime.slice(idx).split("\r\n\r\n")[1] || "";
  const lines = tail.split("\r\n").filter((l) => !l.startsWith("--"));
  for (const line of lines) {
    assert.ok(line.length <= 76, `base64 line too long: ${line.length}`);
  }
});

test("buildMimeMessage includes HTML alternative when provided", () => {
  const mime = buildMimeMessage({
    ...SAMPLE,
    htmlBody: "<p>Thank you for your contribution.</p>",
  }).toString("utf8");
  assert.match(mime, /multipart\/alternative/);
  assert.match(mime, /Content-Type: text\/html/);
  assert.match(mime, /<p>Thank you for your contribution\.<\/p>/);
});

// ----- subject header encoding ----- //

test("encodeHeaderIfNeeded leaves ASCII subjects unchanged", () => {
  assert.equal(encodeHeaderIfNeeded("Donation acknowledgment"), "Donation acknowledgment");
});

test("encodeHeaderIfNeeded Q-encodes non-ASCII subjects (RFC 2047)", () => {
  const out = encodeHeaderIfNeeded("Thank you — Acme Corporation");
  assert.match(out, /^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/);
});
