import express from "express";
import { emitBalance } from "../game/roomEmits.js";
import { catalogueEntry, equippedSlots, itemsFor } from "../game/cosmetics.js";
import { BALANCE_EXPR, balanceOf, spendStages } from "../game/wallet.js";
import Payment from "../models/Payment.js";
import Profile from "../models/Profile.js";
import { audited } from "../utils/audit.js";
import { isDuplicateKey } from "../utils/http.js";
import { HOUR, limiter } from "../utils/limits.js";
import {
  handleReversal,
  heldReversal,
  isReversalEvent,
  reversalEntry
} from "../utils/paymentReversals.js";
import {
  PAYMENT_ACTOR,
  coinsForPayment,
  matchesKeyMode,
  profileFilter,
  stripe
} from "../utils/stripePayments.js";
import {
  POWERUP_FIELDS,
  TOP_UP_PRICES,
  schemas,
  validate
} from "../utils/validate.js";
import { requireVerifiedPlayer } from "./authMiddleware.js";

const PAID_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded"
]);
// Stripe refuses a session that expires less than 30 minutes after it is created, so the extra
// minute covers the time the request takes to reach it.
const CHECKOUT_LIFETIME_SECONDS = 31 * 60;
const POWERUP_PRICE = 40;

// The account's other tabs and devices hear a new balance; a reply reaches only the one that asked.
const tellBalance = (profile) =>
  emitBalance(profile.username, balanceOf(profile));

// After a credit has committed: a notice that cannot be made must not fail the delivery.
async function tellToppedUp(id) {
  try {
    tellBalance(
      await Profile.findById(id).select("username coins currency").lean()
    );
  } catch (error) {
    console.error(`No balance read to send for profile ${id}:`, error);
  }
}

// Records the purchase and credits its coins in one transaction. The unique session id lets the
// first delivery win however late or often the same session is delivered again. The audit row is
// part of the transaction: the delivery that credits leaves exactly one, a redelivery none, and a row
// that cannot be written fails the delivery so Stripe sends it again. A refund or dispute that
// arrived first is applied at once: the purchase is recorded as reversed, no coins are added, the
// account is flagged, and both rows are left.
async function creditPurchase(req, profile, session, coins) {
  const { payment_intent: paymentIntent } = session;
  // A payment reversed before it arrived adds no coins.
  let reversed = false;
  try {
    await audited(req, async (txn, record) => {
      const held = await heldReversal(txn, paymentIntent);
      reversed = Boolean(held);
      await Payment.create(
        [
          {
            sessionId: session.id,
            paymentIntent,
            profile: profile._id,
            coins,
            status: held?.status
          }
        ],
        { session: txn }
      );
      await Profile.updateOne(
        { _id: profile._id },
        held
          ? { $set: { paymentFlagged: true } }
          : { $inc: { "coins.bought": coins } },
        { session: txn }
      );
      await record({
        action: "coin_credit",
        ...PAYMENT_ACTOR,
        target: profile.username,
        detail: `${coins} coins, ${session.id}`
      });
      if (held)
        await record(
          reversalEntry({
            target: profile.username,
            reason: held.reason,
            coins,
            paymentIntent
          })
        );
    });
    if (!reversed) await tellToppedUp(profile._id);
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
  }
}

async function handlePaid(req, event, session) {
  if (session.payment_status !== "paid" || !session.metadata?.username) return;
  if (!matchesKeyMode(event, session.id)) return;

  // A 400 would make Stripe retry for days, and the price can never match later.
  const coins = coinsForPayment(session);
  if (!coins) {
    console.error(
      `Webhook: session ${session.id} paid ${session.amount_total} ${session.currency}, not a shop price, refund it`
    );
    return;
  }

  const filter = profileFilter(session);
  const profile =
    filter &&
    (await Profile.findOne(filter)
      .select("_id username stripeSessions")
      .lean());
  if (!profile) {
    console.error(
      `Webhook: no profile for session ${session.id} (client reference ${session.client_reference_id}, username ${session.metadata.username}), refund it`
    );
    return;
  }
  // Purchases credited before they were recorded in Payment are only in this list.
  if (profile.stripeSessions?.includes(session.id)) return;
  await creditPurchase(req, profile, session, coins);
}

// One update, so the item is bought once and paid for once however many requests arrive at once.
// Null when it is already owned or the coins do not reach.
const sellCosmetic = (username, { id, price }) =>
  Profile.findOneAndUpdate(
    {
      username,
      "cosmetics.owned": { $ne: id },
      $expr: { $gte: [BALANCE_EXPR, price] }
    },
    [
      ...spendStages(price),
      {
        $set: {
          "cosmetics.owned": {
            $setUnion: [
              { $ifNull: ["$cosmetics.owned", []] },
              { $literal: [id] }
            ]
          }
        }
      }
    ],
    { returnDocument: "after", updatePipeline: true }
  ).lean();

const sold = (res, profile) => {
  tellBalance(profile);
  return res.json({
    currency: balanceOf(profile),
    owned: profile.cosmetics.owned
  });
};

// Why a purchase matched nothing: the item is already owned, or the coins do not reach. A top-up
// can land between that write and this read, so covering coins get the write one more time.
async function refusePurchase(res, username, item) {
  const profile = await Profile.findOne({ username })
    .select("coins currency cosmetics.owned")
    .lean();
  if (!profile) return res.status(404).json({ message: "Profile not found." });
  if (profile.cosmetics?.owned?.includes(item.id))
    return res.status(409).json({ message: "Already owned." });
  const balance = balanceOf(profile);
  const retried =
    balance >= item.price ? await sellCosmetic(username, item) : null;
  if (retried) return sold(res, retried);
  return res.status(400).json({
    message: "Not enough coins.",
    missing: Math.max(1, item.price - balance)
  });
}

const router = express.Router();

const checkoutByUser = limiter({
  name: "checkout-user",
  limit: 5,
  windowMs: HOUR,
  key: (req) => req.user?.username,
  // A failed checkout creation (a Stripe error, a missing profile) must not use up the allowance.
  refundIf: (res) => res.statusCode >= 400
});
const checkoutGuards = [
  requireVerifiedPlayer,
  validate({ body: schemas.checkout }),
  checkoutByUser
];
const powerupGuards = [
  requireVerifiedPlayer,
  validate({ body: schemas.powerup })
];
// Generous for a person pressing buttons; it only stops a script writing without end.
const cosmeticsByUser = limiter({
  name: "cosmetics-user",
  limit: 60,
  windowMs: 60_000,
  key: (req) => req.user?.username
});
const buyCosmeticGuards = [
  requireVerifiedPlayer,
  validate({ body: schemas.buyCosmetic }),
  cosmeticsByUser
];
const equipCosmeticGuards = [
  requireVerifiedPlayer,
  validate({ body: schemas.equipCosmetic }),
  cosmeticsByUser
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
    expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_LIFETIME_SECONDS,
    metadata: {
      username,
      amount
    },
    // The refund and dispute events carry the payment's metadata, not the session's.
    payment_intent_data: { metadata: { username, amount } }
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

  if (PAID_EVENTS.has(event.type))
    await handlePaid(req, event, event.data.object);
  else if (isReversalEvent(event.type))
    await handleReversal(req, event, event.data.object);

  // Anything else is acknowledged so Stripe stops retrying it.
  res.status(200).json({ received: true });
});

router.post("/buy-powerup", powerupGuards, async (req, res) => {
  try {
    const username = req.user.username;
    const { powerupName } = req.body;

    const powerupField = POWERUP_FIELDS.get(powerupName);

    const owned = `powerups.${powerupField}`;
    // A pipeline, because the split between earned and bought coins depends on both at write time.
    const updatedProfile = await Profile.findOneAndUpdate(
      { username, $expr: { $gte: [BALANCE_EXPR, POWERUP_PRICE] } },
      [
        ...spendStages(POWERUP_PRICE),
        { $set: { [owned]: { $add: [{ $ifNull: [`$${owned}`, 0] }, 1] } } }
      ],
      { returnDocument: "after", updatePipeline: true }
    ).lean();

    if (!updatedProfile)
      return res.status(400).json({ message: "Not enough currency." });

    tellBalance(updatedProfile);
    return res.status(200).json({
      message: `${powerupName} purchased successfully.`,
      currency: balanceOf(updatedProfile),
      powerups: updatedProfile.powerups
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Error purchasing power-up." });
  }
});

router.get("/cosmetics", requireVerifiedPlayer, async (req, res) => {
  const profile = await Profile.findOne({ username: req.user.username })
    .select("cosmetics coins currency")
    .lean();
  if (!profile) return res.status(404).json({ message: "Profile not found." });

  const owned = profile.cosmetics?.owned ?? [];
  return res.json({
    items: itemsFor(owned),
    owned,
    equipped: equippedSlots(profile.cosmetics?.equipped),
    currency: balanceOf(profile)
  });
});

router.post("/buy-cosmetic", buyCosmeticGuards, async (req, res) => {
  const { username } = req.user;
  const item = catalogueEntry(req.body.id);
  if (item?.source !== "bought")
    return res.status(404).json({ message: "Unknown item." });

  const updated = await sellCosmetic(username, item);
  return updated ? sold(res, updated) : refusePurchase(res, username, item);
});

router.post("/equip-cosmetic", equipCosmeticGuards, async (req, res) => {
  const { username } = req.user;
  const { kind, id } = req.body;
  // `kind` is one of the schema's three, never free text.
  const slot = `cosmetics.equipped.${kind}`;

  if (id === null) {
    await Profile.updateOne({ username }, { $unset: { [slot]: "" } });
  } else {
    const item = catalogueEntry(id);
    if (item && item.kind !== kind)
      return res.status(400).json({ message: "Wrong kind of item." });
    // Ownership is the filter of the write itself, so there is no gap to slip through.
    const { matchedCount } = await Profile.updateOne(
      { username, "cosmetics.owned": id },
      { $set: { [slot]: id } }
    );
    if (!matchedCount) return res.status(409).json({ message: "Not owned." });
  }

  const profile = await Profile.findOne({ username })
    .select("cosmetics.equipped")
    .lean();
  if (!profile) return res.status(404).json({ message: "Profile not found." });
  return res.json({ equipped: equippedSlots(profile.cosmetics?.equipped) });
});

export default router;
