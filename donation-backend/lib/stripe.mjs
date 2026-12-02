import Stripe from "stripe";
import { getParam } from "./config.mjs";

let client = null;

export async function stripe() {
  if (client) return client;
  const key = await getParam(process.env.STRIPE_SECRET_PARAM);
  client = new Stripe(key, { apiVersion: "2024-09-30.acacia" });
  return client;
}
