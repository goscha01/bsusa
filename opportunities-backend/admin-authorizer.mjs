/**
 * API Gateway HTTP v2 request authorizer for /admin/* routes.
 *
 * Verifies a Google-issued ID token using the OFFICIAL `google-auth-library`
 * SDK (not a hand-rolled JWT parser). The library handles:
 *   - JWKS fetch + signature verification
 *   - `iss` ∈ {https://accounts.google.com, accounts.google.com}
 *   - `aud` match against the configured client ID
 *   - `exp` / `nbf` enforcement
 *
 * On top of what the library validates, we enforce:
 *   - `email_verified === true`
 *   - Optional `hd === EXPECTED_HD` (restricts to a specific Workspace
 *     domain when set — EXPECTED_HD=betterstartusa.org by default)
 *   - `email` present in the SSM-stored allowlist
 *
 * Response shape uses `simple responses` (AuthorizerPayloadFormatVersion
 * 2.0 with EnableSimpleResponses: true), so the handler returns
 * `{ isAuthorized: boolean, context: {...} }`.
 *
 * Fail-closed on EVERY branch — unknown errors return `isAuthorized: false`
 * rather than letting the API gateway auto-fail with a 500.
 */

import { OAuth2Client } from 'google-auth-library';
import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';
import { isAllowed } from './lib/allowlist.mjs';

const ssm = new SSMClient({});

// Cache the client ID + OAuth2Client instance per container cold start.
// Rotating the client ID requires a Lambda redeploy (or waiting for the
// container to cycle); documented in infra/google-oauth-setup-guide.md §8.
let cachedClient = null;
let cachedClientId = null;

async function getClient() {
  if (cachedClient) return cachedClient;
  const path = process.env.GOOGLE_CLIENT_ID_SSM_PATH;
  if (!path) return null;
  try {
    const res = await ssm.send(
      new GetParameterCommand({ Name: path, WithDecryption: true }),
    );
    const clientId = (res.Parameter?.Value || '').trim();
    if (!clientId) return null;
    cachedClientId = clientId;
    cachedClient = new OAuth2Client(clientId);
    return cachedClient;
  } catch (e) {
    if (e?.name !== 'ParameterNotFound') {
      console.error('authorizer_client_id_fetch_failed', e?.message || e);
    }
    return null;
  }
}

function deny(reason) {
  // In production we DO NOT include the reason in the response — the
  // frontend only needs 401. But logging the reason helps operators
  // debug "why can't I sign in" without leaking info to callers.
  console.log('admin_auth_deny', reason);
  return { isAuthorized: false };
}

function allow(email) {
  return {
    isAuthorized: true,
    context: {
      actorEmail: email,
    },
  };
}

export async function handler(event) {
  const auth =
    event?.headers?.authorization ||
    event?.headers?.Authorization ||
    event?.identitySource?.[0] ||
    '';
  if (typeof auth !== 'string') return deny('bad_auth_type');
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (!match) return deny('missing_bearer');
  const token = match[1].trim();
  if (!token) return deny('empty_token');

  const client = await getClient();
  if (!client) return deny('client_id_not_configured');

  let payload;
  try {
    const ticket = await client.verifyIdToken({
      idToken: token,
      audience: cachedClientId,
    });
    payload = ticket.getPayload();
  } catch (e) {
    return deny(`verify_failed:${e?.message || 'unknown'}`);
  }

  if (!payload) return deny('no_payload');
  if (payload.email_verified !== true) return deny('email_not_verified');

  const expectedHd = (process.env.EXPECTED_HD || '').trim();
  if (expectedHd && payload.hd !== expectedHd) {
    return deny(`hd_mismatch:expected=${expectedHd} got=${payload.hd}`);
  }

  const email = (payload.email || '').toLowerCase();
  const permitted = await isAllowed(email);
  if (!permitted) return deny(`not_in_allowlist:${email}`);

  return allow(email);
}
