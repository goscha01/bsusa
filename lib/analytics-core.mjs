/**
 * Pure helper functions underlying lib/analytics.ts.
 *
 * Kept as plain .mjs so they can be imported by node:test without a
 * TypeScript/JSX toolchain. lib/analytics.ts re-exports these for runtime
 * use in the Next.js app.
 */

/** @returns {"donations"|"help"|"info"|"other"} */
export function classifyInboxFromEmail(email) {
  if (typeof email !== "string") return "other";
  const e = email.toLowerCase().trim();
  if (e.startsWith("donations@")) return "donations";
  if (e.startsWith("help@")) return "help";
  if (e.startsWith("info@")) return "info";
  return "other";
}

/**
 * Returns true iff the publishable key is a Stripe TEST key.
 * Accepts the key string directly so this is pure (no module globals).
 */
export function isTestModeFromPk(pk) {
  // Any absent / malformed key is treated as test mode so a
  // misconfigured build cannot accidentally fire production conversions.
  if (typeof pk !== "string" || pk === "") return true;
  if (pk.startsWith("pk_live_")) return false;
  return true;
}

/**
 * Appends a `_test` suffix to the event name when in test mode so
 * conversion imports configured on the un-suffixed event cannot
 * accidentally count test payments.
 */
export function suffixForMode(baseEventName, { isTest }) {
  return isTest ? `${baseEventName}_test` : baseEventName;
}
