import express from "express";
import mongoose from "mongoose";
import Profile from "../models/Profile.js";
import Stripe from "stripe";
import {
  POWERUP_FIELDS,
  TOP_UP_PRICES,
  schemas,
  validate
} from "../utils/validate.js";
import { requireVerifiedPlayer } from "./authMiddleware.js";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const SHOP_CURRENCY = "sgd";
const PAID_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded"
]);
// A test-mode event must not credit a live shop, and the reverse.
const isLiveKey = () => /_live_/.test(process.env.STRIPE_SECRET_KEY);

// Coins bought by a payment, from the price the customer paid.
function coinsForPayment({ amount_total, currency }) {
  if (currency !== SHOP_CURRENCY) return undefined;
  for (const [coins, price] of TOP_UP_PRICES) {
    if (price === amount_total) return coins;
  }
}

// The profile a paid session belongs to, or null when its reference is malformed.
function profileFilter({ client_reference_id, metadata }) {
  // shortcut: sessions created before client_reference_id existed carry only the username; remove after their 24 h expiry window.
  if (!client_reference_id) return { username: metadata.username };
  return mongoose.isValidObjectId(client_reference_id)
    ? { _id: client_reference_id }
    : null;
}

// Credits once per checkout session; resolves false when the profile does not exist.
async function creditCoins(filter, sessionId, coins) {
  const { modifiedCount } = await Profile.updateOne(
    { ...filter, stripeSessions: { $ne: sessionId } },
    {
      $inc: { currency: coins },
      $push: { stripeSessions: { $each: [sessionId], $slice: -50 } }
    }
  );

  return modifiedCount === 1 || (await Profile.exists(filter));
}

const router = express.Router();

const checkoutGuards = [
  requireVerifiedPlayer,
  validate({ body: schemas.checkout })
];
const powerupGuards = [
  requireVerifiedPlayer,
  validate({ body: schemas.powerup })
];

router.post("/create-checkout-session", checkoutGuards, async (req, res) => {
  const { amount } = req.body;
  const username = req.user.username;
  const profile = await Profile.findOne({ username }).select("_id");
  if (!profile) return res.status(404).json({ message: "Profile not found." });

  const session = await stripe.checkout.sessions.create({
    payment_method_types: ["card"],
    line_items: [
      {
        price_data: {
          currency: "sgd",
          product_data: {
            name: `${amount} Coins Top-up`
          },
          unit_amount: TOP_UP_PRICES.get(amount)
        },
        quantity: 1
      }
    ],
    mode: "payment",
    success_url: `${process.env.FRONTEND_URL}/?shopSuccess=1`,
    cancel_url: `${process.env.FRONTEND_URL}/play`,
    client_reference_id: String(profile._id),
    metadata: {
      username,
      amount
    }
  });

  res.json({ url: session.url });
});

// The raw body is parsed in server.js, so the signature check sees the exact bytes.
router.post("/webhook", async (req, res) => {
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error("Webhook Error:", err.message);
    return res.status(400).send("Invalid webhook signature.");
  }

  const session = event.data.object;
  const isShopPayment =
    PAID_EVENTS.has(event.type) &&
    session.payment_status === "paid" &&
    session.metadata?.username;

  // Anything else is acknowledged so Stripe stops retrying it.
  if (!isShopPayment) return res.status(200).json({ received: true });

  if (event.livemode !== isLiveKey()) {
    console.warn(
      `Webhook: paid session ${session.id} ignored, livemode ${event.livemode} does not match the Stripe key`
    );
    return res.status(200).json({ received: true });
  }

  // A 400 would make Stripe retry for days, and the price can never match later.
  const coins = coinsForPayment(session);
  if (!coins) {
    console.error(
      `Webhook: session ${session.id} paid ${session.amount_total} ${session.currency}, not a shop price, refund it`
    );
    return res.status(200).json({ received: true });
  }

  const filter = profileFilter(session);
  const credited = filter && (await creditCoins(filter, session.id, coins));
  if (!credited) {
    console.error(
      `Webhook: no profile for session ${session.id} (client reference ${session.client_reference_id}, username ${session.metadata.username}), refund it`
    );
  }

  res.status(200).json({ received: true });
});

router.post("/buy-powerup", powerupGuards, async (req, res) => {
  try {
    const username = req.user.username;
    const { powerupName } = req.body;

    const powerupField = POWERUP_FIELDS.get(powerupName);

    const updatedProfile = await Profile.findOneAndUpdate(
      {
        username,
        $expr: { $gte: ["$currency", 40] }
      },
      {
        $inc: {
          currency: -40,
          [`powerups.${powerupField}`]: 1
        }
      },
      { returnDocument: "after" }
    );

    if (!updatedProfile)
      return res.status(400).json({ message: "Not enough currency." });

    return res.status(200).json({
      message: `${powerupName} purchased successfully.`,
      currency: updatedProfile.currency,
      powerups: updatedProfile.powerups
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Error purchasing power-up." });
  }
});

export default router;
