// One-shot sample acknowledgment PDF generator. Renders the exact PDF the
// Ack Lambda would email a donor, using fictitious data. Writes to disk
// so the file can be opened without touching AWS.
//
// Usage: node scripts/sample-ack-pdf.mjs [output-path]
import { writeFile } from "node:fs/promises";
import { buildAcknowledgmentPdf, buildAckReference } from "../donation-backend/lib/pdf.mjs";

const out = process.argv[2] || "sample-acknowledgment.pdf";

const reference = buildAckReference({
  donationDate: "2026-12-14T15:00:00Z",
  sessionId: "cs_test_SAMPLEab",
});

const bytes = await buildAcknowledgmentPdf({
  donor: {
    legalName: "Acme Corporation, Inc.",
    contactName: "Jane Doe, Director of Finance",
    mailingAddress: {
      line1: "123 Main Street",
      line2: "Suite 400",
      city: "Hollywood",
      state: "FL",
      postalCode: "33019",
      country: "US",
    },
  },
  donationDate: "2026-12-14T15:00:00Z",
  amountCents: 250000,              // $2,500.00
  currency: "usd",
  contributionType: "charitable_donation",
  reference,
  paymentMethodDescription: "Credit card (processed by Stripe)",
});

await writeFile(out, bytes);
console.log(`wrote ${out}  (${bytes.length} bytes, ref=${reference})`);
