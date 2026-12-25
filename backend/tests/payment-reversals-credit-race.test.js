import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import Payment from "../models/Payment.js";
import PaymentReversal from "../models/PaymentReversal.js";
import Profile from "../models/Profile.js";
import {
  deliver,
  reversalEvent,
  sessionEvent,
  stripeSessionsApi
} from "./helpers/stripeWebhook.js";
import { createUser } from "./helpers/users.js";

let player;

beforeEach(async () => {
  player = await createUser({
    username: "buyer",
    profile: { coins: { bought: 10 } }
  });
  vi.spyOn(stripeSessionsApi, "list").mockResolvedValue({ data: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

// Runs the whole credit just before the reversal's next existence check on `model`.
const beforeLookup = (model) => (credit) => {
  const exists = model.exists.bind(model);
  vi.spyOn(model, "exists").mockImplementationOnce(async (filter) => {
    await credit();
    return exists(filter);
  });
};

const CREDIT_COMMITS = [
  ["before the purchase is looked up", beforeLookup(Payment)],
  [
    "between the lookups of the purchase and of the stored reversal",
    beforeLookup(PaymentReversal)
  ],
  [
    "while Stripe lists the sessions of the payment intent",
    (credit) =>
      stripeSessionsApi.list.mockImplementationOnce(async () => {
        await credit();
        return { data: [] };
      })
  ]
];

async function outcome(paymentIntent) {
  const payment = await Payment.findOne({ paymentIntent }).lean();
  const profile = await Profile.findById(player.profile._id).lean();
  const rows = (action) => AuditLog.countDocuments({ action });
  return {
    status: payment?.status,
    coins: profile.coins.bought,
    flagged: profile.paymentFlagged,
    reversalRows: await rows("payment_reversed"),
    creditRows: await rows("coin_credit"),
    heldReversals: await PaymentReversal.countDocuments({
      status: { $exists: true }
    })
  };
}

describe.each([
  ["charge.refunded", "refunded"],
  ["charge.dispute.created", "disputed"]
])("%s handled while the purchase is being credited", (type, status) => {
  it.each(CREDIT_COMMITS)(
    "takes the coins back once when the credit commits %s",
    async (_moment, placeCredit) => {
      const paid = sessionEvent(player);
      const paymentIntent = paid.data.object.payment_intent;
      const reversal = reversalEvent(type, paymentIntent);
      let credit;
      placeCredit(async () => {
        credit = await deliver(paid);
      });
      const takenBackOnce = {
        status,
        coins: 10,
        flagged: true,
        reversalRows: 1,
        creditRows: 1,
        heldReversals: 0
      };

      const res = await deliver(reversal);

      expect([credit?.status, res.status]).toEqual([200, 200]);
      expect(await outcome(paymentIntent)).toEqual(takenBackOnce);

      await deliver(reversal);
      await deliver(paid);

      expect(await outcome(paymentIntent)).toEqual(takenBackOnce);
    }
  );
});
