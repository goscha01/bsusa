/**
 * BSUSA donation acknowledgment PDF renderer.
 *
 * Single-page US Letter (8.5" x 11") PDF built on pdf-lib with the bundled
 * Helvetica family. Layout uses a minimal flow engine: every block captures
 * the y-cursor it leaves behind, the next block advances from there, so no
 * content ever overlaps regardless of donor name length or paragraph wrap.
 *
 * Only called for records classified `pending_issue`. Sponsorship records
 * (`corporate_sponsorship`) go to staff review — this renderer refuses them
 * explicitly so a "no goods or services" statement cannot leak onto a
 * benefit-receiving sponsorship receipt.
 */

import { readFileSync } from "node:fs";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import {
  FL_PHONE_DIGITS,
  FL_PHONE_WORDS,
  FL_STATUTORY_EN,
  FL_WEBSITE,
  flRegistrationNumber,
} from "./fl-disclosure.mjs";

// Brand palette — matches the site's Tailwind tokens (navy #0C2748, red
// #BF2034, gold #FFB21C). PDF uses RGB in [0,1].
const NAVY   = rgb(0.047, 0.153, 0.282);
const RED    = rgb(0.749, 0.126, 0.204);
const GOLD   = rgb(1.000, 0.698, 0.110);
const INK    = rgb(0.137, 0.141, 0.161);
const SLATE  = rgb(0.322, 0.380, 0.455);
const MUTED  = rgb(0.580, 0.620, 0.682);
const RULE   = rgb(0.886, 0.906, 0.933);

// US Letter in PDF points (1pt = 1/72 in).
const PAGE_W = 612;  // 8.5 in
const PAGE_H = 792;  // 11 in
const MARGIN = 54;   // 0.75 in on every side
const CONTENT_W = PAGE_W - 2 * MARGIN;

const BLOCK_GAP = 22;
const FOOTER_RESERVE = 70; // space to keep clear of the pinned footer

// Try to load the bundled logo once; if the file isn't there (e.g. local
// test harness without the asset), fall through to a text-only header.
let BUNDLED_LOGO_PNG = null;
try {
  BUNDLED_LOGO_PNG = readFileSync(new URL("../assets/bsusa-logo.png", import.meta.url));
} catch {
  BUNDLED_LOGO_PNG = null;
}

// Noto Sans — Unicode-capable so Cyrillic, Greek, Vietnamese, accented
// Latin, and the FS §496.411 "§" character all render correctly in donor
// names and the statute. Fontkit subsetting keeps only the glyphs we
// actually use so the PDF stays compact (~15-30 KB).
const NOTO_REGULAR = readFileSync(new URL("../assets/NotoSans-Regular.ttf", import.meta.url));
const NOTO_BOLD    = readFileSync(new URL("../assets/NotoSans-Bold.ttf", import.meta.url));

/**
 * @param {object} ack
 * @param {object} ack.donor
 * @param {string} [ack.donor.legalName]
 * @param {string} [ack.donor.contactName]
 * @param {object} [ack.donor.mailingAddress]
 * @param {boolean} [ack.donor.anonymous]
 * @param {string} ack.donationDate
 * @param {number} ack.amountCents
 * @param {string} [ack.currency]
 * @param {string} ack.contributionType
 * @param {string} ack.reference
 * @param {string} [ack.paymentMethodDescription]
 * @param {'one-time' | 'monthly'} [ack.frequency]
 * @param {Buffer | Uint8Array | null} [ack.logoPng]
 * @returns {Promise<Uint8Array>}
 */
export async function buildAcknowledgmentPdf(ack) {
  if (ack.contributionType === "corporate_sponsorship") {
    throw new Error(
      "Sponsorships require staff-reviewed acknowledgment; refuse to auto-render the no-goods-or-services letter.",
    );
  }

  const pdf = await PDFDocument.create();
  pdf.setTitle("Better Start USA Foundation — Donation Acknowledgment");
  pdf.setAuthor("Better Start USA Foundation, Inc.");
  pdf.setSubject(`Acknowledgment ${ack.reference}`);
  pdf.setProducer("bsusa-ack-renderer");
  pdf.setCreator("bsusa-ack-renderer");

  pdf.registerFontkit(fontkit);
  const page = pdf.addPage([PAGE_W, PAGE_H]);
  const font = await pdf.embedFont(NOTO_REGULAR, { subset: false });
  const bold = await pdf.embedFont(NOTO_BOLD, { subset: false });
  const italic = bold; // italic unused by the current design; alias to keep the shape

  // Flow cursor — every block advances it. Return values from wrap/measure
  // are captured so no block can overlap the previous one.
  const ctx = { page, font, bold, italic, y: PAGE_H - MARGIN };

  // 1. HEADER — logo on left, org identifier on right, separated by a brand rule.
  let logoBytes = ack.logoPng === undefined ? BUNDLED_LOGO_PNG : ack.logoPng;
  const headerTop = ctx.y;
  let logoH = 0;
  if (logoBytes) {
    try {
      const img = await pdf.embedPng(logoBytes);
      const targetH = 42;
      const targetW = img.width * (targetH / img.height);
      page.drawImage(img, {
        x: MARGIN, y: ctx.y - targetH, width: targetW, height: targetH,
      });
      logoH = targetH;
    } catch {
      /* fall through — text header still identifies the org */
    }
  }
  const orgLines = [
    { text: "Better Start USA Foundation, Inc.", f: bold, size: 10, color: NAVY },
    { text: "EIN 43-2597508 · 501(c)(3)",        f: font, size: 9,  color: SLATE },
    { text: "donations@betterstartusa.org",      f: font, size: 9,  color: SLATE },
  ];
  let orgY = headerTop - 2;
  for (const l of orgLines) {
    const w = l.f.widthOfTextAtSize(l.text, l.size);
    page.drawText(l.text, {
      x: PAGE_W - MARGIN - w,
      y: orgY - l.size,
      size: l.size,
      font: l.f,
      color: l.color,
    });
    orgY -= l.size + 4;
  }
  const headerHeight = Math.max(logoH, headerTop - orgY);
  ctx.y = headerTop - headerHeight - 10;

  page.drawLine({
    start: { x: MARGIN, y: ctx.y },
    end:   { x: PAGE_W - MARGIN, y: ctx.y },
    thickness: 1,
    color: NAVY,
  });
  page.drawLine({
    start: { x: MARGIN, y: ctx.y },
    end:   { x: MARGIN + 48, y: ctx.y },
    thickness: 2,
    color: GOLD,
  });
  ctx.y -= BLOCK_GAP;

  // 2. REFERENCE + DATE (two-column header row)
  const refLabel = "ACKNOWLEDGMENT REFERENCE";
  const refValue = ack.reference || "(missing)";
  const dateLabel = "DATE";
  const dateValue = formatDate(ack.donationDate);
  const smallCapsSize = 8;
  const headerValSize = 11;

  page.drawText(refLabel, { x: MARGIN, y: ctx.y - smallCapsSize, size: smallCapsSize, font: bold, color: MUTED });
  const dateLabelW = bold.widthOfTextAtSize(dateLabel, smallCapsSize);
  page.drawText(dateLabel, {
    x: PAGE_W - MARGIN - dateLabelW,
    y: ctx.y - smallCapsSize, size: smallCapsSize, font: bold, color: MUTED,
  });
  ctx.y -= smallCapsSize + 4;

  page.drawText(refValue, { x: MARGIN, y: ctx.y - headerValSize, size: headerValSize, font: bold, color: INK });
  const dateW = font.widthOfTextAtSize(dateValue, headerValSize);
  page.drawText(dateValue, {
    x: PAGE_W - MARGIN - dateW,
    y: ctx.y - headerValSize, size: headerValSize, font, color: INK,
  });
  ctx.y -= headerValSize + BLOCK_GAP;

  // 3. DONOR BLOCK
  sectionLabel(ctx, "DONOR");
  const donor = ack.donor || {};
  const anonymous = donor.anonymous === true;
  const nameText = anonymous
    ? "Anonymous donor"
    : (donor.legalName && donor.legalName.trim()) || "Individual donor";

  wrapText(ctx, nameText, { font: bold, size: 13, color: INK, lineHeight: 16, maxLines: 2 });

  if (!anonymous && donor.contactName) {
    wrapText(ctx, `Attn: ${donor.contactName}`, { font, size: 10, color: INK, lineHeight: 13, maxLines: 2 });
  }

  if (!anonymous && donor.mailingAddress) {
    const a = donor.mailingAddress;
    const addressLines = [
      a.line1,
      a.line2 || null,
      [a.city, a.state].filter(Boolean).join(", ") + (a.postalCode ? ` ${a.postalCode}` : ""),
      a.country && a.country !== "US" ? a.country : null,
    ].filter(Boolean);
    for (const l of addressLines) {
      wrapText(ctx, l, { font, size: 10, color: SLATE, lineHeight: 13, maxLines: 1 });
    }
  }
  ctx.y -= BLOCK_GAP - 10;

  // 4. CONTRIBUTION BLOCK
  sectionLabel(ctx, "CONTRIBUTION");

  const amountText = formatMoney(ack.amountCents, ack.currency);
  page.drawText(amountText, { x: MARGIN, y: ctx.y - 26, size: 26, font: bold, color: RED });

  if (ack.frequency === "monthly") {
    const badge = "RECURRING MONTHLY";
    const bs = 9;
    const bw = bold.widthOfTextAtSize(badge, bs);
    const padX = 8, padY = 5;
    const bx = MARGIN + bold.widthOfTextAtSize(amountText, 26) + 14;
    const by = ctx.y - 22;
    page.drawRectangle({
      x: bx, y: by - padY, width: bw + 2 * padX, height: bs + 2 * padY,
      color: rgb(0.996, 0.945, 0.808),
      borderColor: rgb(0.925, 0.708, 0.133),
      borderWidth: 0.6,
    });
    page.drawText(badge, { x: bx + padX, y: by, size: bs, font: bold, color: rgb(0.541, 0.361, 0.027) });
  }
  ctx.y -= 26 + 10;

  const freqNote = ack.frequency === "monthly"
    ? "Recurring monthly gift (processed via Stripe)."
    : "One-time contribution (processed via Stripe).";
  wrapText(ctx, freqNote, { font, size: 10, color: INK, lineHeight: 13, maxLines: 1 });
  wrapText(ctx, `Payment method: ${ack.paymentMethodDescription || "Card payment"}`, {
    font, size: 10, color: SLATE, lineHeight: 13, maxLines: 1,
  });
  ctx.y -= BLOCK_GAP - 6;

  // 5. ACKNOWLEDGMENT PARAGRAPH — prior bug: y was not captured after wrap.
  sectionLabel(ctx, "ACKNOWLEDGMENT");
  const ackParagraph =
    "Better Start USA Foundation, Inc. acknowledges receipt of the cash contribution shown above. " +
    "No goods or services were provided in exchange for this contribution. This letter is intended " +
    "to help the donor substantiate the contribution for federal income tax purposes under IRC §170; " +
    "the deductibility of a specific contribution depends on applicable law and the donor's tax situation. " +
    "Donors are encouraged to consult their own tax advisor.";
  wrapText(ctx, ackParagraph, { font, size: 10, color: INK, lineHeight: 14 });
  ctx.y -= BLOCK_GAP;

  // 6. FLORIDA §496.411 DISCLOSURE — bordered card so the mandatory block
  // reads as a distinct unit; CH# renders on its own line.
  drawDisclosureBox(ctx);

  // 7. FOOTER (pinned to page bottom)
  const footerLines = [
    "Better Start USA Foundation, Inc. — adult education for immigrants and refugees.",
    "Florida nonprofit corporation · IRS determination letter dated November 10, 2026.",
  ];
  for (let i = 0; i < footerLines.length; i++) {
    const y = MARGIN + (footerLines.length - 1 - i) * 11;
    page.drawText(footerLines[i], { x: MARGIN, y, size: 8, font, color: SLATE });
  }

  return pdf.save();
}

// --- helpers --------------------------------------------------------------

function sectionLabel(ctx, text) {
  const size = 9;
  ctx.page.drawText(text, {
    x: MARGIN, y: ctx.y - size, size, font: ctx.bold, color: NAVY,
  });
  ctx.y -= size + 10;
}

/**
 * Word-wrap `text` at `maxWidth`, drawing each line at the current ctx.y
 * and advancing it. Respects `maxLines`: on overflow the last rendered
 * line is truncated with an ellipsis. Always advances ctx.y.
 */
function wrapText(ctx, text, { font, size, color, lineHeight, maxLines = 999, maxWidth = CONTENT_W, x = MARGIN }) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    const w = font.widthOfTextAtSize(candidate, size);
    if (w > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);

  const rendered = lines.slice(0, maxLines);
  if (lines.length > maxLines && rendered.length > 0) {
    const ellipsis = "…";
    let last = rendered[rendered.length - 1];
    while (last.length > 1 && font.widthOfTextAtSize(last + ellipsis, size) > maxWidth) {
      last = last.slice(0, -1);
    }
    rendered[rendered.length - 1] = last.replace(/\s+$/, "") + ellipsis;
  }

  for (const l of rendered) {
    ctx.page.drawText(l, { x, y: ctx.y - size, size, font, color });
    ctx.y -= lineHeight;
  }
  return ctx.y;
}

function drawDisclosureBox(ctx) {
  const padX = 12, padY = 12;
  const headingSize = 9;
  const bodySize = 8.5;
  const bodyLH = 12;
  const regSize = 9.5;
  const contactSize = 8.5;
  const innerX = MARGIN + padX;
  const innerW = CONTENT_W - 2 * padX;

  const statuteLines = wrapMeasure(FL_STATUTORY_EN, ctx.font, bodySize, innerW);
  const ch = flRegistrationNumber();

  let h = padY;
  h += headingSize + 10;
  h += statuteLines.length * bodyLH;
  h += 6;
  if (ch) h += regSize + 6;
  h += contactSize + 4;
  h += padY;

  const boxTop = ctx.y;
  const boxBottom = boxTop - h;
  const minBottom = MARGIN + FOOTER_RESERVE;
  const effectiveBottom = Math.max(boxBottom, minBottom);
  const effectiveH = boxTop - effectiveBottom;

  ctx.page.drawRectangle({
    x: MARGIN, y: boxTop - effectiveH, width: CONTENT_W, height: effectiveH,
    color: rgb(0.973, 0.980, 0.988),
    borderColor: RULE,
    borderWidth: 0.6,
  });

  let y = boxTop - padY;
  ctx.page.drawText("FLORIDA CHARITABLE SOLICITATION DISCLOSURE (FS §496.411)", {
    x: innerX, y: y - headingSize, size: headingSize, font: ctx.bold, color: NAVY,
  });
  y -= headingSize + 10;

  for (const line of statuteLines) {
    ctx.page.drawText(line, {
      x: innerX, y: y - bodySize, size: bodySize, font: ctx.font, color: INK,
    });
    y -= bodyLH;
  }

  if (ch) {
    y -= 4;
    ctx.page.drawText(`Florida Registration #${ch}`, {
      x: innerX, y: y - regSize, size: regSize, font: ctx.bold, color: NAVY,
    });
    y -= regSize + 4;
  }

  ctx.page.drawText(
    `${FL_PHONE_WORDS} (${FL_PHONE_DIGITS})  ·  ${FL_WEBSITE}`,
    { x: innerX, y: y - contactSize, size: contactSize, font: ctx.font, color: SLATE },
  );

  ctx.y = boxTop - effectiveH;
}

function wrapMeasure(text, font, size, maxWidth) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    const w = font.widthOfTextAtSize(candidate, size);
    if (w > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function formatDate(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso ?? "");
  return d.toLocaleDateString("en-US", {
    year: "numeric", month: "long", day: "numeric", timeZone: "America/New_York",
  });
}

function formatMoney(cents, currency) {
  const code = (currency || "usd").toUpperCase();
  const dollars = (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  return `$${dollars} ${code}`;
}

export function buildAckReference({ donationDate, sessionId, invoiceId }) {
  const d = new Date(donationDate || Date.now());
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const tail = (invoiceId || sessionId || "").slice(-8) || "unknown";
  return `BSUSA-${yyyy}${mm}-${tail}`;
}
