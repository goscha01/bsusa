/**
 * BSUSA submissions Lambda.
 *
 * Handles POST /{type} where type ∈ {apply, volunteer, partner}.
 *
 * Reliability properties:
 *  - Honeypot: if the client-side honeypot field has any value, the request
 *    is silently accepted (200 OK) with no DynamoDB write. Bots see success,
 *    legitimate users never fill a hidden field.
 *  - Consent: every submission type requires server-side-verified booleans.
 *  - Idempotency: the client includes a `idempotencyKey` UUID per form
 *    mount. Primary key is SUBMISSION#<key>, written with
 *    attribute_not_exists; duplicate delivery returns the same id.
 *  - Deselected program answers: for /apply, programAnswers keys are
 *    intersected with the `programs` array before persistence.
 *  - Length caps + body size cap enforced before any downstream work.
 *  - CORS pinned to ALLOWED_ORIGIN.
 *
 * Environment:
 *   DDB_TABLE         - DynamoDB submissions table name
 *   ALLOWED_ORIGIN    - comma-separated list, e.g. https://www.betterstartusa.org,https://www.bsusa.org
 *   NOTIFY_TO         - e.g. info@betterstartusa.org
 *   NOTIFY_FROM       - e.g. "BSUSA Site <noreply@betterstartusa.org>" (must be an SES-verified identity)
 *   IP_HASH_SALT      - random string for hashing client IPs
 */

import { createHash, randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";

const base = new DynamoDBClient({});
const ddb = DynamoDBDocumentClient.from(base, { marshallOptions: { removeUndefinedValues: true } });
const ses = new SESClient({});

const TABLE = process.env.DDB_TABLE;
const NOTIFY_TO = process.env.NOTIFY_TO || "";
const NOTIFY_FROM = process.env.NOTIFY_FROM || "";
const SALT = process.env.IP_HASH_SALT || "";

let currentOrigin = "";

function pickOrigin(event) {
  const allowed = (process.env.ALLOWED_ORIGIN || "").split(",").map(s => s.trim()).filter(Boolean);
  const reqOrigin = event?.headers?.origin || event?.headers?.Origin || "";
  return allowed.includes(reqOrigin) ? reqOrigin : (allowed[0] || "");
}

const ALLOWED_TYPES = new Set(["apply", "volunteer", "partner"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_BODY_BYTES = 64 * 1024;
const KNOWN_PROGRAM_SLUGS = new Set([
  "english",
  "emotional-support",
  "life-in-america",
  "career",
  "start-business",
  "buy-business",
]);
const PROGRAM_ANSWER_KEYS = {
  english: "english",
  "emotional-support": "emotional",
  "life-in-america": "life",
  career: "career",
  "start-business": "startBiz",
  "buy-business": "buyBiz",
};

function cors() {
  return {
    "Access-Control-Allow-Origin": currentOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Vary": "Origin",
  };
}

function reply(statusCode, body) {
  return {
    statusCode,
    headers: { "content-type": "application/json", ...cors() },
    body: JSON.stringify(body),
  };
}

function hashIp(ip) {
  if (!ip) return undefined;
  return createHash("sha256").update(`${SALT}:${ip}`).digest("hex").slice(0, 32);
}

function str(v, max) {
  if (typeof v !== "string") return "";
  const s = v.trim();
  return s.length > max ? s.slice(0, max) : s;
}

function bool(v) {
  return v === true || v === "true";
}

function cleanIdempotencyKey(v) {
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  if (s.length < 8 || s.length > 80) return undefined;
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return undefined;
  return s;
}

/**
 * Pure honeypot check — exported for test.
 *
 * `hp` is a hidden-field honeypot on every form. `website` is ALSO a
 * honeypot on /apply and /volunteer (forms that have no real website field)
 * but it's a LEGITIMATE user-visible field on /partner — so skip the
 * website check there (otherwise partners who fill in their organization
 * URL get silently dropped with no DynamoDB write).
 */
export function isHoneypot(payload, type) {
  const hpHp = typeof payload?.hp === "string" ? payload.hp.trim() : "";
  const hpWebsite = type === "partner"
    ? ""
    : (typeof payload?.website === "string" ? payload.website.trim() : "");
  return !!(hpHp || hpWebsite);
}

export function sanitize(payload, type) {
  if (type === "apply") {
    const rawProgs = Array.isArray(payload.programs) ? payload.programs : [];
    const programs = Array.from(
      new Set(
        rawProgs
          .filter((x) => typeof x === "string")
          .map((x) => x.slice(0, 40))
          .filter((x) => KNOWN_PROGRAM_SLUGS.has(x))
      )
    );
    // Strict intersection: only keep answers for currently-selected programs.
    const rawAnswers = payload.programAnswers && typeof payload.programAnswers === "object"
      ? payload.programAnswers
      : {};
    const programAnswers = {};
    for (const slug of programs) {
      const key = PROGRAM_ANSWER_KEYS[slug];
      if (key && rawAnswers[key] && typeof rawAnswers[key] === "object") {
        programAnswers[key] = rawAnswers[key];
      }
    }
    return {
      firstName: str(payload.firstName, 80),
      lastName: str(payload.lastName, 80),
      email: str(payload.email, 254),
      phone: str(payload.phone, 40),
      country: str(payload.country, 80),
      state: str(payload.state, 80),
      city: str(payload.city, 80),
      preferredLanguage: str(payload.preferredLanguage, 40),
      englishProficiency: str(payload.englishProficiency, 20),
      preferredContact: str(payload.preferredContact, 20),
      programs,
      programAnswers,
      consentPrivacy: bool(payload.consentPrivacy),
      consentContact: bool(payload.consentContact),
    };
  }
  if (type === "volunteer") {
    const interests = Array.isArray(payload.interests)
      ? Array.from(new Set(payload.interests.filter((x) => typeof x === "string").map((x) => x.slice(0, 40))))
      : [];
    return {
      firstName: str(payload.firstName, 80),
      lastName: str(payload.lastName, 80),
      email: str(payload.email, 254),
      phone: str(payload.phone, 40),
      city: str(payload.city, 80),
      state: str(payload.state, 80),
      background: str(payload.background, 700),
      languages: str(payload.languages, 200),
      interests,
      availability: str(payload.availability, 200),
      consent: bool(payload.consent),
    };
  }
  // partner
  const category = (() => {
    const raw = typeof payload.category === "string" ? payload.category.trim().toLowerCase() : "";
    return raw === "major-gift" ? "major-gift" : "partnership";
  })();
  return {
    organization: str(payload.organization, 200),
    contactName: str(payload.contactName, 120),
    email: str(payload.email, 254),
    phone: str(payload.phone, 40),
    // NOTE: for /partner, the `website` field is a legitimate input (organization
    // website). The honeypot gate above already ran — any value here is intentional.
    website: str(payload.website, 200),
    partnerType: str(payload.partnerType, 80),
    services: str(payload.services, 700),
    cooperation: str(payload.cooperation, 700),
    category,
    // Major-gift-only extras: indicative amount band, preferred contact method,
    // sponsorship-benefits ask. Always-present fields so the DDB shape is stable.
    giftAmountBand: category === "major-gift" ? str(payload.giftAmountBand, 60) : "",
    giftPaymentMethod: category === "major-gift" ? str(payload.giftPaymentMethod, 60) : "",
    giftBenefits: category === "major-gift" ? str(payload.giftBenefits, 700) : "",
    consent: bool(payload.consent),
  };
}

function validate(type, data) {
  if (type === "apply") {
    if (!data.firstName || !data.lastName) return "missing_name";
    if (!EMAIL_RE.test(data.email)) return "invalid_email";
    if (!data.programs || data.programs.length === 0) return "missing_programs";
    if (!data.consentPrivacy || !data.consentContact) return "consent_required";
    return null;
  }
  if (type === "volunteer") {
    if (!data.firstName || !data.lastName) return "missing_name";
    if (!EMAIL_RE.test(data.email)) return "invalid_email";
    if (!data.consent) return "consent_required";
    return null;
  }
  if (type === "partner") {
    if (!data.organization || !data.contactName) return "missing_contact";
    if (!EMAIL_RE.test(data.email)) return "invalid_email";
    if (!data.consent) return "consent_required";
    return null;
  }
  return "unknown_type";
}

function genericNotificationBody(type, variant) {
  const when = new Date().toISOString();
  const common = [
    `Submitted: ${when}`,
    "",
    "Open the submissions DynamoDB table for full details.",
    "This notification intentionally omits personal and assessment data.",
  ];
  if (type === "apply") return [`A new BSUSA program application was submitted.`, ...common].join("\n");
  if (type === "volunteer") return [`A new BSUSA volunteer application was submitted.`, ...common].join("\n");
  if (variant === "major-gift") {
    return [
      `A new BSUSA major-gift inquiry was submitted.`,
      "",
      "This submission indicated a gift of $10,000 or more, or a multi-year / sponsorship / wire arrangement.",
      "Review promptly — major-gift inquiries typically expect a same- or next-business-day response.",
      ...common,
    ].join("\n");
  }
  return [`A new BSUSA partner inquiry was submitted.`, ...common].join("\n");
}

async function notify(type, variant) {
  if (!NOTIFY_TO || !NOTIFY_FROM) return;
  const subject = variant === "major-gift"
    ? "New BSUSA major-gift inquiry"
    : `New BSUSA ${type} submission`;
  try {
    await ses.send(new SendEmailCommand({
      Source: NOTIFY_FROM,
      Destination: { ToAddresses: [NOTIFY_TO] },
      Message: {
        Subject: { Data: subject },
        Body: { Text: { Data: genericNotificationBody(type, variant) } },
      },
    }));
  } catch (e) {
    console.error("ses_send_failed", e?.message || e);
  }
}

export async function handler(event) {
  currentOrigin = pickOrigin(event);
  if (event.requestContext?.http?.method === "OPTIONS") {
    return { statusCode: 204, headers: cors(), body: "" };
  }

  const rawPath = event.rawPath || event.requestContext?.http?.path || "";
  const type = rawPath.replace(/^\/+/, "").split("/")[0].toLowerCase();
  if (!ALLOWED_TYPES.has(type)) {
    return reply(404, { error: "unknown_endpoint" });
  }

  const raw = event.body || "{}";
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
    return reply(413, { error: "payload_too_large" });
  }

  let payload;
  try { payload = JSON.parse(raw); } catch { return reply(400, { error: "invalid_json" }); }

  // Honeypot enforcement — if present, silently 200 without storing or notifying.
  if (isHoneypot(payload, type)) {
    return reply(200, { id: "accepted" });
  }

  const data = sanitize(payload, type);
  const err = validate(type, data);
  if (err) return reply(400, { error: err });

  const idempotencyKey = cleanIdempotencyKey(payload.idempotencyKey) || randomUUID();
  const createdAt = new Date().toISOString();
  const sourceIp = event.requestContext?.http?.sourceIp || event.headers?.["x-forwarded-for"];
  const ipHash = hashIp((sourceIp || "").toString().split(",")[0].trim());
  const userAgent = (event.headers?.["user-agent"] || "").toString().slice(0, 300);
  const pk = `SUBMISSION#${idempotencyKey}`;

  try {
    await ddb.send(new PutCommand({
      TableName: TABLE,
      Item: { pk, type, createdAt, payload: data, ipHash, userAgent },
      ConditionExpression: "attribute_not_exists(pk)",
    }));
  } catch (e) {
    if (e?.name === "ConditionalCheckFailedException") {
      // Duplicate delivery — treat as success with the same id, no new notification.
      return reply(200, { id: idempotencyKey, duplicate: true });
    }
    console.error("ddb_put_failed", e?.message || e);
    return reply(500, { error: "store_failed" });
  }

  // Best-effort — never fail the request if notification fails.
  const variant = type === "partner" && data.category === "major-gift" ? "major-gift" : undefined;
  notify(type, variant).catch(() => undefined);

  return reply(200, { id: idempotencyKey });
}
