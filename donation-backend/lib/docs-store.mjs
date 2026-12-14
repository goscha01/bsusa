/**
 * Private S3 bucket for acknowledgment PDFs.
 *
 * Objects are:
 *   - Written server-side only.
 *   - Never exposed via public S3 URLs.
 *   - Downloaded via presigned GETs issued by an IAM-authorized
 *     operator process (PR B does NOT ship a public document-download
 *     endpoint — admin reissue is CLI-based, see README).
 *
 * Key scheme:
 *   acknowledgments/{yyyy}/{mm}/{reference}/{docId}.pdf
 *
 * Buckets are configured via CloudFormation:
 *   - Block all public access
 *   - SSE-S3
 *   - Versioning enabled (every reissue creates a new version)
 *   - 7-year retention baseline documented in the CFN template (subject
 *     to CPA/legal review — not enforced via Object Lock to keep lawful
 *     data-retention changes possible).
 */

import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";

const s3 = new S3Client({});

export function buildDocKey({ reference, donationDate, docId }) {
  const d = new Date(donationDate || Date.now());
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `acknowledgments/${yyyy}/${mm}/${reference}/${docId}.pdf`;
}

/**
 * Upload a PDF buffer. Returns { bucket, key, docId, versionId }.
 */
export async function putAcknowledgmentPdf({ bucket, pdfBytes, reference, donationDate, metadata = {} }) {
  const docId = `doc_${randomUUID()}`;
  const Key = buildDocKey({ reference, donationDate, docId });
  const res = await s3.send(new PutObjectCommand({
    Bucket: bucket,
    Key,
    Body: pdfBytes,
    ContentType: "application/pdf",
    ServerSideEncryption: "AES256",
    // S3 metadata is lowercased by S3 and limited in size — only store the
    // minimum needed to trace a PDF back to a donation. Full donor record
    // stays in DynamoDB.
    Metadata: {
      reference,
      "ack-doc-id": docId,
      ...sanitizeMetadata(metadata),
    },
  }));
  return { bucket, key: Key, docId, versionId: res.VersionId || null };
}

/**
 * Admin-only: generate a short-lived presigned URL for an operator to
 * download a PDF. NEVER invoked from a public HTTP route; only via a
 * CLI invocation of the reissue Lambda with IAM credentials.
 *
 * @param {object} opts
 * @param {string} opts.bucket
 * @param {string} opts.key
 * @param {number} [opts.expiresSeconds=900]  default 15 min
 */
export async function presignDownload({ bucket, key, expiresSeconds = 900 }) {
  const cmd = new GetObjectCommand({ Bucket: bucket, Key: key });
  return getSignedUrl(s3, cmd, { expiresIn: expiresSeconds });
}

function sanitizeMetadata(md) {
  const out = {};
  for (const [k, v] of Object.entries(md)) {
    if (typeof v !== "string") continue;
    const key = k.toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 60);
    out[key] = v.slice(0, 200);
  }
  return out;
}
