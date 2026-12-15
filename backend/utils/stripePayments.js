import mongoose from "mongoose";
import Stripe from "stripe";
import { TOP_UP_PRICES } from "./validate.js";

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const SHOP_CURRENCY = "sgd";
// The webhook acts without a session: the payment provider is the actor of its audit rows.
export const PAYMENT_ACTOR = { actor: "stripe", actorRole: "system" };
// A test-mode event must not credit a live shop, and the reverse.
const isLiveKey = () => /_live_/.test(process.env.STRIPE_SECRET_KEY);

export function matchesKeyMode(event, id) {
  if (event.livemode === isLiveKey()) return true;
  console.warn(
    `Webhook: ${id} ignored, livemode ${event.livemode} does not match the Stripe key`
  );
  return false;
}

// Coins bought by a payment, from the price the customer paid.
export function coinsForPayment({ amount_total, currency }) {
  if (currency !== SHOP_CURRENCY) return undefined;
  for (const [coins, price] of TOP_UP_PRICES) {
    if (price === amount_total) return coins;
  }
}

// The profile a paid session belongs to, or null when its reference is malformed.
export function profileFilter({ client_reference_id, metadata }) {
  // shortcut: sessions created before client_reference_id existed carry only the username; remove after their 24 h expiry window.
  if (!client_reference_id) return { username: metadata.username };
  return mongoose.isValidObjectId(client_reference_id)
    ? { _id: client_reference_id }
    : null;
}
