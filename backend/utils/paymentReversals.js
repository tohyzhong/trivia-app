import { FOLD_STAGES } from "../game/wallet.js";
import Payment from "../models/Payment.js";
import PaymentReversal from "../models/PaymentReversal.js";
import Profile from "../models/Profile.js";
import { audited } from "./audit.js";
import { isDuplicateKey } from "./http.js";
import {
  PAYMENT_ACTOR,
  coinsForPayment,
  matchesKeyMode,
  profileFilter,
  stripe
} from "./stripePayments.js";

// A refund takes the coins back only when the charge is fully refunded; a dispute always does.
const REVERSALS = new Map([
  [
    "charge.refunded",
    {
      status: "refunded",
      reason: "refund",
      applies: (c) => c.refunded === true
    }
  ],
  [
    "charge.dispute.created",
    { status: "disputed", reason: "dispute", applies: () => true }
  ]
]);

export const isReversalEvent = (type) => REVERSALS.has(type);

/** The audit entry of a purchase taken back; its reason, payment intent and coins also go in the security line. */
export const reversalEntry = ({ target, reason, coins, paymentIntent }) => ({
  action: "payment_reversed",
  ...PAYMENT_ACTOR,
  target,
  detail: `${reason}, ${coins} coins, ${paymentIntent}`,
  fields: { reason, paymentIntent, coins }
});

// Removes the coins of a purchase from the bought ones (never below 0), flags the account and leaves the audit row,
// inside the caller's transaction.
async function takeBack(txn, record, payment, paymentIntent, reason) {
  const profile = await Profile.findOneAndUpdate(
    { _id: payment.profile },
    [
      ...FOLD_STAGES,
      {
        $set: {
          "coins.bought": {
            $max: [0, { $subtract: ["$coins.bought", payment.coins] }]
          },
          paymentFlagged: true
        }
      }
    ],
    { session: txn, updatePipeline: true, projection: { username: 1 } }
  );
  await record(
    reversalEntry({
      target: profile?.username ?? String(payment.profile),
      reason,
      coins: payment.coins,
      paymentIntent
    })
  );
}

// Takes a still-paid purchase back once: marks it and takes its coins back, all in one
// transaction. Answers true, or false when it is unknown or was already taken back.
function reversePurchase(req, paymentIntent, { status, reason }) {
  return audited(req, async (txn, record) => {
    const payment = await Payment.findOneAndUpdate(
      { paymentIntent, status: "paid" },
      { status },
      { session: txn }
    );
    if (!payment) return false;
    await takeBack(txn, record, payment, paymentIntent, reason);
    return true;
  });
}

// The checkout session of a payment intent, or undefined when Stripe lists none. A failed lookup
// is logged without the key or the customer and thrown, so the delivery answers 500 and Stripe
// sends it again.
async function sessionOf(paymentIntent) {
  try {
    const { data } = await stripe.checkout.sessions.list({
      payment_intent: paymentIntent,
      limit: 1
    });
    return data[0];
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "payment_session_lookup_failed",
        paymentIntent,
        error: err.name
      })
    );
    throw err;
  }
}

// The coins an older purchase was credited with: the amount its session recorded, which is what
// the credit added; the price table only when the session has none.
function creditedCoins(session) {
  const recorded = Number.parseInt(session.metadata?.amount, 10);
  return recorded > 0 ? recorded : coinsForPayment(session);
}

// The profile a listed session was credited to, or null when it was not credited.
async function creditedProfile(session) {
  const filter = session.metadata?.username && profileFilter(session);
  const profile =
    filter &&
    (await Profile.findOne(filter).select("_id stripeSessions").lean());
  return profile?.stripeSessions?.includes(session.id) ? profile : null;
}

// A purchase credited before payments were recorded is only in the profile's list of session ids,
// and its payment intent was never stored. Stripe names the session of the intent: when the
// profile was credited for it, the purchase is recorded as reversed and its coins taken back at
// once. Answers true, or false when the intent is not such a purchase.
async function reverseOlderPurchase(req, paymentIntent, { status, reason }) {
  const session = await sessionOf(paymentIntent);
  const coins = session && creditedCoins(session);
  const profile = coins && (await creditedProfile(session));
  if (!profile) return false;

  try {
    return await audited(req, async (txn, record) => {
      await Payment.create(
        [
          {
            sessionId: session.id,
            paymentIntent,
            profile: profile._id,
            coins,
            status
          }
        ],
        { session: txn }
      );
      await takeBack(
        txn,
        record,
        { profile: profile._id, coins },
        paymentIntent,
        reason
      );
      return true;
    });
  } catch (err) {
    // A delivery of the same reversal got there first.
    if (!isDuplicateKey(err)) throw err;
    return false;
  }
}

/**
 * The refund or dispute stored for the payment intent, or null, read inside the credit's
 * transaction. This is the credit's half of the protocol `settleUnrecorded` keeps for a reversal
 * that arrives first: both write the one record of the intent (a no-op here when it exists), so a
 * reversal running at the same time conflicts with the credit, and the retry sees the other's write
 * instead of both missing each other.
 */
export async function heldReversal(txn, paymentIntent) {
  try {
    const record = await PaymentReversal.findOneAndUpdate(
      { paymentIntent },
      { $setOnInsert: { paymentIntent } },
      { upsert: true, returnDocument: "before", session: txn }
    ).lean();
    return record?.status ? record : null;
  } catch (err) {
    // Not "already credited": fail the delivery so Stripe sends it again and the record is there.
    if (isDuplicateKey(err))
      throw new Error(
        "The record of the payment intent was written meanwhile",
        {
          cause: err
        }
      );
    throw err;
  }
}

// A reversal no purchase is recorded for: an older purchase is taken back at once, any other is
// kept for the credit of its paid event to find. A purchase found recorded after all is taken
// back: a credit that committed meanwhile left it paid.
async function settleUnrecorded(req, event, paymentIntent, reversal) {
  if (await reverseOlderPurchase(req, paymentIntent, reversal)) return;
  if (await Payment.exists({ paymentIntent })) {
    await reversePurchase(req, paymentIntent, reversal);
    return;
  }

  // The credit writes this record in its transaction: the two conflict instead of missing each
  // other. A record that already holds a reversal keeps it.
  const { upsertedCount, modifiedCount } = await PaymentReversal.updateOne(
    { paymentIntent },
    [
      {
        $set: {
          status: { $ifNull: ["$status", reversal.status] },
          reason: { $ifNull: ["$reason", reversal.reason] }
        }
      }
    ],
    { upsert: true, updatePipeline: true }
  );
  if (upsertedCount || modifiedCount)
    console.error(
      JSON.stringify({
        event: "payment_reversal_unmatched",
        type: event.type,
        paymentIntent
      })
    );
  // A credit that committed since the check above did not see the record.
  await reversePurchase(req, paymentIntent, reversal);
}

/** Takes back the coins of the purchase a refund or dispute event names, once however often it is sent. */
export async function handleReversal(req, event, object) {
  const reversal = REVERSALS.get(event.type);
  if (!reversal.applies(object) || !matchesKeyMode(event, object.id)) return;

  const paymentIntent = object.payment_intent;
  // A charge made without a payment intent has none to find a purchase by.
  if (typeof paymentIntent !== "string" || !paymentIntent) return;
  if (await reversePurchase(req, paymentIntent, reversal)) return;
  const recorded =
    (await Payment.exists({ paymentIntent })) ||
    (await PaymentReversal.exists({ paymentIntent }));
  // A credit that committed since the first attempt left the purchase paid.
  if (recorded) await reversePurchase(req, paymentIntent, reversal);
  else await settleUnrecorded(req, event, paymentIntent, reversal);
}
