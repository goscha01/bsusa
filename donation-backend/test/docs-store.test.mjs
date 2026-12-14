/**
 * S3 key-pathing tests. Does NOT hit S3.
 * Run: `node --test donation-backend/test/docs-store.test.mjs`
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { buildDocKey } from "../lib/docs-store.mjs";

test("buildDocKey nests by donation year + month + reference + docId", () => {
  const key = buildDocKey({
    reference: "BSUSA-202612-abcd1234",
    donationDate: "2026-12-14T12:00:00Z",
    docId: "doc_11111111-2222-3333-4444-555555555555",
  });
  assert.equal(key, "acknowledgments/2026/12/BSUSA-202612-abcd1234/doc_11111111-2222-3333-4444-555555555555.pdf");
});

test("buildDocKey zero-pads month", () => {
  const key = buildDocKey({
    reference: "BSUSA-202602-xx",
    donationDate: "2026-02-03T00:00:00Z",
    docId: "doc_1",
  });
  assert.match(key, /^acknowledgments\/2026\/02\//);
});

test("buildDocKey falls back to current date when donationDate missing", () => {
  const key = buildDocKey({ reference: "BSUSA-x-y", docId: "doc_2" });
  assert.match(key, /^acknowledgments\/\d{4}\/\d{2}\/BSUSA-x-y\/doc_2\.pdf$/);
});
