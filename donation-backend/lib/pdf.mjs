/**
 * BSUSA donation acknowledgment PDF renderer.
 *
 * Builds a single-page letter-sized PDF using pdf-lib. No browser, no fonts
 * beyond the bundled standard 14 — keeps the Lambda cold start cheap.
 *
 * Only called for acknowledgment-eligible records (classifyAcknowledgment
 * === "pending_issue"). Sponsorship records (contributionType =
 * "corporate_sponsorship") must enter staff review instead — the caller
 * should refuse to render the standard "no goods or services" statement
 * for those records.
 */

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { flDisclosurePdfLines } from "./fl-disclosure.mjs";

const NAVY = rgb(0.106, 0.212, 0.361);     // #1B365D
const RED  = rgb(0.749, 0.126, 0.204);     // #BF2034
const INK  = rgb(0.137, 0.141, 0.161);     // ~#232429
const SLATE = rgb(0.361, 0.408, 0.498);

const PAGE_W = 612; // 8.5 in
const PAGE_H = 792; // 11 in
const MARGIN = 54;  // 0.75 in

/**
 * @param {object} ack
 * @param {object} ack.donor              { legalName, contactName, mailingAddress }
 * @param {string} ack.donationDate       ISO timestamp
 * @param {number} ack.amountCents
 * @param {string} ack.currency           'usd'
 * @param {string} ack.contributionType   'charitable_donation' | 'corporate_sponsorship'
 * @param {string} ack.reference          Unique donation reference (e.g. ACK-2026-abc123)
 * @param {string} ack.paymentMethodDescription  e.g. "Credit card" (no PAN!)
 * @param {Buffer} [ack.logoPng]          Optional logo bytes to embed
 * @returns {Promise<Uint8Array>}
 */
export async function buildAcknowledgmentPdf(ack) {
  if (ack.contributionType === "corporate_sponsorship") {
    throw new Error("Sponsorships require staff-reviewed acknowledgment; refuse to auto-render the no-goods-or-services letter.");
  }

  const pdf = await PDFDocument.create();
  pdf.setTitle("Better Start USA Foundation — Donation Acknowledgment");
  pdf.setAuthor("Better Start USA Foundation, Inc.");
  pdf.setSubject(`Acknowledgment ${ack.reference}`);
  pdf.setProducer("bsusa-ack-renderer");
  pdf.setCreator("bsusa-ack-renderer");

  const page = pdf.addPage([PAGE_W, PAGE_H]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let y = PAGE_H - MARGIN;

  // Header: logo (optional) + org name
  if (ack.logoPng) {
    try {
      const img = await pdf.embedPng(ack.logoPng);
      const targetH = 48;
      const scale = targetH / img.height;
      const targetW = img.width * scale;
      page.drawImage(img, { x: MARGIN, y: y - targetH, width: targetW, height: targetH });
      y -= targetH + 8;
    } catch {
      // bad logo bytes — fall through to text-only header
    }
  }
  page.drawText("Better Start USA Foundation, Inc.", {
    x: MARGIN, y: y - 14, size: 14, font: bold, color: NAVY,
  });
  y -= 30;
  page.drawText("2501 S Ocean Dr Apt 1104, Hollywood, FL 33019", {
    x: MARGIN, y, size: 9, font, color: SLATE,
  });
  y -= 12;
  page.drawText("EIN 43-2597508 · 501(c)(3) public charity · donations@betterstartusa.org", {
    x: MARGIN, y, size: 9, font, color: SLATE,
  });

  // Reference + date header
  y -= 28;
  page.drawText(`Acknowledgment reference: ${ack.reference}`, {
    x: MARGIN, y, size: 10, font: bold, color: INK,
  });
  y -= 14;
  page.drawText(`Date: ${formatDate(ack.donationDate)}`, {
    x: MARGIN, y, size: 10, font, color: INK,
  });

  // Donor block
  y -= 32;
  page.drawText("Donor", { x: MARGIN, y, size: 10, font: bold, color: NAVY });
  y -= 14;
  page.drawText(ack.donor.legalName, { x: MARGIN, y, size: 11, font: bold, color: INK });
  if (ack.donor.contactName) {
    y -= 14;
    page.drawText(`Attn: ${ack.donor.contactName}`, { x: MARGIN, y, size: 10, font, color: INK });
  }
  if (ack.donor.mailingAddress) {
    const a = ack.donor.mailingAddress;
    y -= 14;
    page.drawText(a.line1, { x: MARGIN, y, size: 10, font, color: INK });
    if (a.line2) {
      y -= 12;
      page.drawText(a.line2, { x: MARGIN, y, size: 10, font, color: INK });
    }
    y -= 12;
    page.drawText(`${a.city}, ${a.state} ${a.postalCode}`, { x: MARGIN, y, size: 10, font, color: INK });
  }

  // Contribution block
  y -= 32;
  page.drawText("Contribution", { x: MARGIN, y, size: 10, font: bold, color: NAVY });
  y -= 18;

  const amountText = formatMoney(ack.amountCents, ack.currency);
  page.drawText(amountText, { x: MARGIN, y, size: 22, font: bold, color: RED });

  y -= 20;
  page.drawText(`Payment method: ${ack.paymentMethodDescription || "Card payment"}`, {
    x: MARGIN, y, size: 10, font, color: INK,
  });
  y -= 14;
  page.drawText("Form: Cash contribution (processed via Stripe).", {
    x: MARGIN, y, size: 10, font, color: INK,
  });

  // Acknowledgment language — IRS §170(f)(8) alignment
  y -= 30;
  page.drawText("Acknowledgment", { x: MARGIN, y, size: 10, font: bold, color: NAVY });
  y -= 16;
  drawWrapped(page, font, 10, INK, MARGIN, y,
    "Better Start USA Foundation, Inc. acknowledges receipt of the cash contribution shown above. " +
    "No goods or services were provided in exchange for this contribution. " +
    "This letter is intended to help the donor substantiate the contribution for federal income tax " +
    "purposes under IRC §170; the deductibility of a specific contribution depends on applicable " +
    "law and the donor's tax situation. Donors are encouraged to consult their own tax advisor.",
    PAGE_W - 2 * MARGIN, 14,
  );

  // Florida §496.411 charitable solicitation disclosure — required on every
  // acknowledgment to a FL donor; we ship it on all acknowledgments since
  // donors come from any state and we solicit nationwide.
  y -= 28;
  page.drawText("Florida Charitable Solicitation Disclosure", {
    x: MARGIN, y, size: 9, font: bold, color: NAVY,
  });
  y -= 12;
  for (const line of flDisclosurePdfLines()) {
    y = drawWrapped(page, font, 8, SLATE, MARGIN, y, line, PAGE_W - 2 * MARGIN, 11);
  }

  // Footer with legal
  page.drawText("Better Start USA Foundation, Inc. — adult education for immigrants and refugees.", {
    x: MARGIN, y: MARGIN + 18, size: 8, font, color: SLATE,
  });
  page.drawText("Florida nonprofit corporation · IRS determination letter dated November 10, 2026.", {
    x: MARGIN, y: MARGIN + 8, size: 8, font, color: SLATE,
  });

  return pdf.save();
}

function formatDate(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "America/New_York" });
}

function formatMoney(cents, currency) {
  const code = (currency || "usd").toUpperCase();
  const dollars = (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  return `$${dollars} ${code}`;
}

/**
 * Minimal word-wrap for pdf-lib pages. Not perfect but good enough for
 * the short, fixed body copy.
 */
function drawWrapped(page, font, size, color, x, startY, text, maxWidth, lineHeight) {
  const words = text.split(/\s+/);
  let line = "";
  let y = startY;
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    const w = font.widthOfTextAtSize(candidate, size);
    if (w > maxWidth && line) {
      page.drawText(line, { x, y, size, font, color });
      y -= lineHeight;
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) page.drawText(line, { x, y, size, font, color });
  return y - lineHeight;
}

/** Build a stable, human-readable reference id for a donation record. */
export function buildAckReference({ donationDate, sessionId, invoiceId }) {
  const d = new Date(donationDate || Date.now());
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  // Keep the id compact + traceable. Use the Stripe id's last 8 chars.
  const tail = (invoiceId || sessionId || "").slice(-8) || "unknown";
  return `BSUSA-${yyyy}${mm}-${tail}`;
}
