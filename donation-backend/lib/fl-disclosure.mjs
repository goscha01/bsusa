/**
 * Florida Statute §496.411 charitable solicitation disclosure — backend copy.
 *
 * Mirrors the constants in components/FloridaSolicitationDisclosure.tsx. The
 * statutory English text must appear verbatim on donation acknowledgment
 * emails and PDF receipts that reach Florida donors (i.e. all donors,
 * since we solicit nationwide and will receive gifts from FL residents).
 *
 * CH registration number:
 *   - Set via Lambda env var FL_CH_NUMBER (propagated from CFN SSM param).
 *   - Only rendered when the value matches /^CH\d{4,}$/ — any pending /
 *     placeholder value is suppressed so we never display an un-issued
 *     number as a real registration.
 */

export const FL_STATUTORY_EN =
  "A COPY OF THE OFFICIAL REGISTRATION AND FINANCIAL INFORMATION MAY BE OBTAINED FROM THE DIVISION OF CONSUMER SERVICES BY CALLING TOLL-FREE (800-435-7352) WITHIN THE STATE. REGISTRATION DOES NOT IMPLY ENDORSEMENT, APPROVAL, OR RECOMMENDATION BY THE STATE.";

export const FL_PHONE_WORDS = "1-800-HELP-FLA";
export const FL_PHONE_DIGITS = "1-800-435-7352";
export const FL_WEBSITE = "www.FloridaConsumerHelp.com";

export function flRegistrationNumber() {
  const raw = (process.env.FL_CH_NUMBER || "").trim().toUpperCase();
  return /^CH\d{4,}$/.test(raw) ? raw : "";
}

/**
 * Plain-text disclosure block for SES email bodies. Keep the formatting
 * stable so operators can grep for the block in logs / mail copies.
 */
export function flDisclosurePlainText() {
  const ch = flRegistrationNumber();
  const suffix = ch ? ` Florida Registration #${ch}.` : "";
  return [
    "Florida Charitable Solicitation Disclosure (FS §496.411):",
    FL_STATUTORY_EN + suffix,
    `${FL_PHONE_WORDS} (${FL_PHONE_DIGITS}) | ${FL_WEBSITE}`,
  ].join("\n");
}

/**
 * Lines ready for the PDF renderer to draw inline. Caller is responsible
 * for font + wrapping; this returns the normalized content, not layout.
 */
export function flDisclosurePdfLines() {
  const ch = flRegistrationNumber();
  const suffix = ch ? ` Florida Registration #${ch}.` : "";
  return [
    `Florida Charitable Solicitation Disclosure (FS §496.411): ${FL_STATUTORY_EN}${suffix}`,
    `${FL_PHONE_WORDS} (${FL_PHONE_DIGITS}) · ${FL_WEBSITE}`,
  ];
}

/**
 * Single-line form for Stripe-controlled surfaces (Checkout custom_text
 * + payment_intent / subscription description). Stripe's own receipt
 * emails render the payment_intent / subscription description, so this
 * is what carries the disclosure to donors whose primary receipt comes
 * from Stripe rather than the BSUSA acknowledgment pipeline. Kept to
 * one paragraph (no newlines) so the Stripe UI formats it predictably.
 */
export function flDisclosureCompact() {
  const ch = flRegistrationNumber();
  const suffix = ch ? ` Florida Registration #${ch}.` : "";
  return `Florida: ${FL_STATUTORY_EN}${suffix} ${FL_PHONE_WORDS} (${FL_PHONE_DIGITS}) / ${FL_WEBSITE}.`;
}
