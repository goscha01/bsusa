import Stripe from "stripe";
import { getParam } from "./config.mjs";

let client = null;

export async function stripe() {
  if (client) return client;
  const key = await getParam(process.env.STRIPE_SECRET_PARAM);

  // A11: refuse to run if the configured STRIPE_MODE doesn't match the
  // actual key prefix. Prevents a test-mode stack ever accepting a live key
  // (or vice versa) by misconfiguration. Accepts both standard secret keys
  // (sk_live_ / sk_test_) and restricted keys (rk_live_ / rk_test_).
  const expectedMode = process.env.STRIPE_MODE;
  const actualPrefix =
    key.startsWith("sk_live_") || key.startsWith("rk_live_") ? "live" :
    key.startsWith("sk_test_") || key.startsWith("rk_test_") ? "test" :
    "unknown";
  if (expectedMode !== actualPrefix) {
    throw new Error(`Stripe key mode mismatch: STRIPE_MODE=${expectedMode} but secret is ${actualPrefix}. Refusing to run.`);
  }

  client = new Stripe(key, { apiVersion: "2024-09-30.acacia" });
  return client;
}
