/**
 * SES v2 mailer with PDF attachment.
 *
 * Builds a RFC 5322 MIME message (multipart/mixed: text + application/pdf)
 * and sends it via SES v2 SendEmailCommand using Content.Raw.Data — the
 * only shape that supports attachments.
 *
 * SES identity: must be verified (domain or address) in the account's
 * SES region. For BSUSA the `betterstartusa.org` domain identity is already
 * verified in us-east-1 and out of sandbox (see Obsidian 2026-12-10).
 */

import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";

const ses = new SESv2Client({});

/**
 * @param {object} opts
 * @param {string} opts.from         e.g. 'Better Start USA Foundation <donations@betterstartusa.org>'
 * @param {string} opts.replyTo      e.g. 'donations@betterstartusa.org'
 * @param {string} opts.to           single recipient
 * @param {string} opts.subject
 * @param {string} opts.textBody     plain-text body
 * @param {string} [opts.htmlBody]   optional HTML body
 * @param {string} opts.pdfFilename  e.g. 'BSUSA-ack-BSUSA-202612-abcd1234.pdf'
 * @param {Uint8Array|Buffer} opts.pdfBytes
 * @param {string} [opts.configurationSetName] SES configuration set (for bounces/complaints tracking)
 * @returns {Promise<string>} SES MessageId
 */
export async function sendAcknowledgmentEmail(opts) {
  const mime = buildMimeMessage(opts);
  const res = await ses.send(new SendEmailCommand({
    FromEmailAddress: opts.from,
    Destination: { ToAddresses: [opts.to] },
    ReplyToAddresses: opts.replyTo ? [opts.replyTo] : undefined,
    ConfigurationSetName: opts.configurationSetName || undefined,
    Content: {
      Raw: { Data: mime },
    },
  }));
  return res.MessageId;
}

/**
 * Hand-rolled MIME builder. We keep it tiny (no nodemailer dep) because the
 * structure is fixed: one text part + one PDF attachment.
 *
 * Returns a Uint8Array suitable for SES Content.Raw.Data.
 */
export function buildMimeMessage(opts) {
  const boundary = `----BSUSA_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const pdfB64 = toBase64(opts.pdfBytes);
  const pdfB64Wrapped = wrap76(pdfB64);

  const headers = [
    `From: ${opts.from}`,
    `To: ${opts.to}`,
    opts.replyTo ? `Reply-To: ${opts.replyTo}` : null,
    `Subject: ${encodeHeaderIfNeeded(opts.subject)}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
  ].filter(Boolean).join("\r\n");

  const parts = [];

  if (opts.htmlBody) {
    // When HTML is provided, use multipart/alternative so clients that can't
    // render HTML fall back to text.
    const altBoundary = `${boundary}_alt`;
    parts.push(
      `--${boundary}`,
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      ``,
      `--${altBoundary}`,
      `Content-Type: text/plain; charset=UTF-8`,
      `Content-Transfer-Encoding: 8bit`,
      ``,
      opts.textBody,
      ``,
      `--${altBoundary}`,
      `Content-Type: text/html; charset=UTF-8`,
      `Content-Transfer-Encoding: 8bit`,
      ``,
      opts.htmlBody,
      ``,
      `--${altBoundary}--`,
    );
  } else {
    parts.push(
      `--${boundary}`,
      `Content-Type: text/plain; charset=UTF-8`,
      `Content-Transfer-Encoding: 8bit`,
      ``,
      opts.textBody,
      ``,
    );
  }

  // PDF attachment
  parts.push(
    `--${boundary}`,
    `Content-Type: application/pdf; name="${opts.pdfFilename}"`,
    `Content-Disposition: attachment; filename="${opts.pdfFilename}"`,
    `Content-Transfer-Encoding: base64`,
    ``,
    pdfB64Wrapped,
    ``,
    `--${boundary}--`,
    ``,
  );

  const body = parts.join("\r\n");
  const message = `${headers}\r\n\r\n${body}`;
  return Buffer.from(message, "utf8");
}

function toBase64(bytes) {
  if (Buffer.isBuffer(bytes)) return bytes.toString("base64");
  return Buffer.from(bytes).toString("base64");
}

/** RFC 5322 recommends 76-char lines for base64 bodies. */
function wrap76(b64) {
  const chunks = [];
  for (let i = 0; i < b64.length; i += 76) chunks.push(b64.slice(i, i + 76));
  return chunks.join("\r\n");
}

/**
 * If the subject contains any non-ASCII character, encode using RFC 2047
 * Q-encoding so SES forwards it safely. For plain ASCII subjects (the
 * common case for BSUSA acknowledgments), pass through unchanged.
 */
export function encodeHeaderIfNeeded(s) {
  // eslint-disable-next-line no-control-regex
  if (/^[\x00-\x7F]*$/.test(s)) return s;
  const b64 = Buffer.from(s, "utf8").toString("base64");
  return `=?UTF-8?B?${b64}?=`;
}
