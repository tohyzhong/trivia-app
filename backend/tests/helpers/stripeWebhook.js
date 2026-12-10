import Stripe from "stripe";
import { request } from "./testApp.js";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

/** The Stripe client the shop route builds, for faking its API calls. */
export const stripeSessionsApi = Object.getPrototypeOf(
  stripe.checkout.sessions
);

let sequence = 0;

/** A paid checkout session event as Stripe sends it; 149 SGD cents is the 100-coin top-up. */
export function sessionEvent(
  player,
  overrides = {},
  { id, livemode = false } = {}
) {
  return {
    id: id ?? `evt_${++sequence}`,
    type: "checkout.session.completed",
    livemode,
    data: {
      object: {
        id: `cs_test_${++sequence}`,
        payment_intent: `pi_test_${++sequence}`,
        payment_status: "paid",
        amount_total: 149,
        currency: "sgd",
        client_reference_id: String(player.profile._id),
        metadata: { username: player.username, amount: "100" },
        ...overrides
      }
    }
  };
}

/** A refund (`charge.refunded`) or dispute (`charge.dispute.created`) event for a payment intent. */
export function reversalEvent(type, paymentIntent, overrides = {}) {
  return {
    id: `evt_${++sequence}`,
    type,
    livemode: false,
    data: {
      object: {
        id: `obj_test_${++sequence}`,
        payment_intent: paymentIntent,
        refunded: true,
        ...overrides
      }
    }
  };
}

/** Posts an event signed like Stripe signs it. */
export function deliver(
  event,
  { secret = process.env.STRIPE_WEBHOOK_SECRET } = {}
) {
  const payload = JSON.stringify(event);
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret
  });
  return request
    .post("/api/shop/webhook")
    .set("content-type", "application/json")
    .set("stripe-signature", signature)
    .send(payload);
}
