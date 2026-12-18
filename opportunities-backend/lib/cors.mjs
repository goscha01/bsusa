/**
 * CORS reflection matching the pattern used by donation-backend and
 * submissions-backend. Reads `ALLOWED_ORIGIN` as a comma-separated list,
 * reflects the request's Origin header if it matches, otherwise returns
 * the first allowlisted origin so browsers see a deterministic value.
 *
 * Call `cors(event)` once per handler invocation and reuse the returned
 * object for all reply headers, including the OPTIONS preflight response.
 */
export function cors(event) {
  const allowed = (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const reqOrigin = event?.headers?.origin || event?.headers?.Origin || '';
  const origin = allowed.includes(reqOrigin) ? reqOrigin : allowed[0] || '';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, authorization',
    Vary: 'Origin',
  };
}

export function reply(statusCode, body, corsHeaders) {
  return {
    statusCode,
    headers: { 'content-type': 'application/json', ...corsHeaders },
    body: body === undefined ? '' : JSON.stringify(body),
  };
}
