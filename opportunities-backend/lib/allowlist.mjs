/**
 * Admin email allowlist cached per Lambda container.
 *
 * Source of truth: SSM SecureString parameter `/bsusa/admin/allowlist`,
 * stored as a JSON array of lowercase email addresses. Operator updates
 * it via `aws ssm put-parameter --overwrite`; the Lambda picks up the
 * change within one cache TTL without a redeploy.
 *
 * Fail-closed semantics: if the parameter is absent, unreadable, or
 * contains an empty array, `isAllowed()` returns false for every
 * email. This is the correct behavior on a fresh deploy — no admin
 * can reach the admin API until the operator explicitly populates the
 * allowlist.
 */

import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';

const ssm = new SSMClient({});
const CACHE_TTL_MS = 60_000;

let cachedSet = null;
let cachedAt = 0;

async function fetchAllowlist() {
  const path = process.env.ALLOWLIST_SSM_PATH;
  if (!path) return new Set();
  try {
    const res = await ssm.send(
      new GetParameterCommand({ Name: path, WithDecryption: true }),
    );
    const raw = res.Parameter?.Value || '';
    if (!raw) return new Set();
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // Also accept comma-separated for operator convenience.
      parsed = raw.split(',');
    }
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed
        .filter((s) => typeof s === 'string')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.includes('@')),
    );
  } catch (e) {
    if (e?.name !== 'ParameterNotFound') {
      console.error('allowlist_fetch_failed', e?.message || e);
    }
    return new Set();
  }
}

export async function isAllowed(email) {
  if (!email) return false;
  const now = Date.now();
  if (!cachedSet || now - cachedAt > CACHE_TTL_MS) {
    cachedSet = await fetchAllowlist();
    cachedAt = now;
  }
  return cachedSet.has(email.toLowerCase());
}

/**
 * Exported for tests — resets the module-level cache so a test can
 * stub the SSM client and assert refetch behavior.
 */
export function _resetCacheForTests() {
  cachedSet = null;
  cachedAt = 0;
}
