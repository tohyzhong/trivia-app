import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import Payment from "../models/Payment.js";
import PaymentReversal from "../models/PaymentReversal.js";
import Profile from "../models/Profile.js";
import { concurrently } from "./helpers/concurrently.js";
import {
  deliver,
  reversalEvent,
  sessionEvent,
  stripeSessionsApi
} from "./helpers/stripeWebhook.js";
import { createUser } from "./helpers/users.js";

const REFUND = "charge.refunded";
const DISPUTE = "charge.dispute.created";

let player;
let infoLog;
let errorLog;

beforeEach(async () => {
  player = await createUser({
    username: "buyer",
    profile: { coins: { bought: 10 } }
  });
  // No purchase is listed for a payment intent unless a test says so.
  vi.spyOn(stripeSessionsApi, "list").mockResolvedValue({ data: [] });
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  infoLog = vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const profile = () => Profile.findById(player.profile._id);
const coins = async () => (await profile()).coins.bought;

// Pays for 100 coins and answers the payment intent the later refund or dispute names.
async function buyHundredCoins() {
  const event = sessionEvent(player);
  await deliver(event);
  return event.data.object.payment_intent;
}

const reversalLines = () =>
  infoLog.mock.calls
    .map(([line]) => JSON.parse(line))
    .filter(({ event }) => event === "payment_reversed");

describe.each([
  ["a refund", REFUND, "refund"],
  ["a dispute", DISPUTE, "dispute"]
])("%s of a coin purchase", (_name, type, reason) => {
  it("takes the purchased coins back once, flags the account and logs one line, however often it is redelivered", async () => {
    const intent = await buyHundredCoins();
    const event = reversalEvent(type, intent);

    const results = [await deliver(event), await deliver(event)];

    expect(results.map((res) => res.status)).toEqual([200, 200]);
    expect(await coins()).toBe(10);
    expect((await profile()).paymentFlagged).toBe(true);
    expect(reversalLines()).toHaveLength(1);
    expect(reversalLines()[0]).toMatchObject({
      reason,
      paymentIntent: intent,
      coins: 100
    });
  });

  it("never takes the balance below 0 when the coins are already spent", async () => {
    const intent = await buyHundredCoins();
    await Profile.updateOne(
      { _id: player.profile._id },
      { "coins.bought": 30 }
    );

    await deliver(reversalEvent(type, intent));

    expect(await coins()).toBe(0);
  });

  it("takes the coins back once when many copies arrive at once", async () => {
    const intent = await buyHundredCoins();
    const event = reversalEvent(type, intent);

    await concurrently(8, () => deliver(event));

    expect(await coins()).toBe(10);
  });

  it("acknowledges a payment it never recorded, changes nothing and logs the event type and payment intent", async () => {
    const res = await deliver(reversalEvent(type, "pi_unknown"));

    expect(res.status).toBe(200);
    expect(await coins()).toBe(10);
    expect((await profile()).paymentFlagged).not.toBe(true);
    const lines = errorLog.mock.calls.map(([line]) => JSON.parse(line));
    expect(lines).toEqual([
      {
        event: "payment_reversal_unmatched",
        type,
        paymentIntent: "pi_unknown"
      }
    ]);
  });
});

describe.each([
  ["a refund", REFUND, "refund", "refunded"],
  ["a dispute", DISPUTE, "dispute", "disputed"]
])("%s that arrives before its paid event", (_name, type, reason, status) => {
  it("leaves the coins unchanged, flags the account and records the purchase as reversed, with both audit rows", async () => {
    const paid = sessionEvent(player);
    const intent = paid.data.object.payment_intent;

    await deliver(reversalEvent(type, intent));
    expect(await coins()).toBe(10);
    const res = await deliver(paid);

    expect(res.status).toBe(200);
    expect(await coins()).toBe(10);
    expect((await profile()).paymentFlagged).toBe(true);
    const payment = await Payment.findOne({ paymentIntent: intent }).lean();
    expect(payment).toMatchObject({
      sessionId: paid.data.object.id,
      coins: 100,
      status
    });
    const rows = await AuditLog.find().sort({ _id: 1 }).lean();
    expect(rows.map(({ action, target }) => [action, target])).toEqual([
      ["coin_credit", "buyer"],
      ["payment_reversed", "buyer"]
    ]);
    expect(rows[1].detail).toBe(`${reason}, 100 coins, ${intent}`);
    expect(reversalLines()).toEqual([
      expect.objectContaining({
        reason,
        paymentIntent: intent,
        coins: 100,
        target: "buyer"
      })
    ]);
  });

  it("changes nothing more when the reversal is redelivered, before and after the paid event", async () => {
    const paid = sessionEvent(player);
    const reversal = reversalEvent(type, paid.data.object.payment_intent);

    await deliver(reversal);
    await deliver(reversal);
    await deliver(paid);
    await deliver(reversal);
    await deliver(paid);

    expect(await coins()).toBe(10);
    expect(await PaymentReversal.countDocuments()).toBe(1);
    expect(await Payment.countDocuments()).toBe(1);
    expect(await AuditLog.countDocuments({ action: "payment_reversed" })).toBe(
      1
    );
    expect(await AuditLog.countDocuments({ action: "coin_credit" })).toBe(1);
  });

  it("credits a purchase whose payment intent no reversal named", async () => {
    await deliver(reversalEvent(type, "pi_other"));

    await deliver(sessionEvent(player));

    expect(await coins()).toBe(110);
    expect((await profile()).paymentFlagged).not.toBe(true);
  });
});

describe.each([
  ["a refund", REFUND, "refunded"],
  ["a dispute", DISPUTE, "disputed"]
])(
  "%s delivered while the credit of its purchase is in flight",
  (_name, type, status) => {
    it("leaves the coins unchanged and both audit rows, however the two interleave", async () => {
      const paid = sessionEvent(player);
      const reached = Promise.withResolvers();
      const release = Promise.withResolvers();
      const create = Payment.create.bind(Payment);
      // Holds the credit transaction after it has read the reversal record and before it commits.
      vi.spyOn(Payment, "create").mockImplementationOnce(async (...args) => {
        reached.resolve();
        await release.promise;
        return create(...args);
      });

      const credit = Promise.resolve(deliver(paid));
      await reached.promise;
      const reversal = Promise.resolve(
        deliver(reversalEvent(type, paid.data.object.payment_intent))
      );
      // Lets the reversal run as far as it can while the credit is held; a reversal that has to wait
      // for the credit stays put here, one that does not has finished.
      await new Promise((resolve) => setTimeout(resolve, 300));
      release.resolve();
      const answers = await Promise.all([credit, reversal]);

      expect(answers.map((res) => res.status)).toEqual([200, 200]);
      expect(await coins()).toBe(10);
      expect((await profile()).paymentFlagged).toBe(true);
      expect(
        (await Payment.findOne({ sessionId: paid.data.object.id })).status
      ).toBe(status);
      const rows = await AuditLog.find().sort({ _id: 1 }).lean();
      expect(rows.map(({ action }) => action).sort()).toEqual([
        "coin_credit",
        "payment_reversed"
      ]);
    });
  }
);

// The checkout session Stripe lists for a payment intent: a purchase credited before payments were
// recorded is only in the profile's list of session ids.
const listedSession = (overrides = {}) => ({
  id: "cs_test_older",
  payment_intent: "pi_test_older",
  amount_total: 149,
  currency: "sgd",
  client_reference_id: String(player.profile._id),
  metadata: { username: "buyer" },
  ...overrides
});
const listSessions = (...sessions) =>
  stripeSessionsApi.list.mockResolvedValue({ data: sessions });

describe.each([
  ["a refund", REFUND, "refund", "refunded"],
  ["a dispute", DISPUTE, "dispute", "disputed"]
])(
  "%s of a purchase credited before payments were recorded",
  (_name, type, reason, status) => {
    beforeEach(async () => {
      await Profile.updateOne(
        { _id: player.profile._id },
        { "coins.bought": 110, stripeSessions: ["cs_test_older"] }
      );
      listSessions(listedSession());
    });

    it("takes the coins back once, flags the account and records the purchase as reversed with one audit row, however often it is redelivered", async () => {
      const event = reversalEvent(type, "pi_test_older");

      await deliver(event);
      await deliver(event);

      expect(await coins()).toBe(10);
      expect((await profile()).paymentFlagged).toBe(true);
      expect(
        await Payment.findOne({ paymentIntent: "pi_test_older" })
      ).toMatchObject({
        sessionId: "cs_test_older",
        coins: 100,
        status
      });
      const rows = await AuditLog.find({ action: "payment_reversed" }).lean();
      expect(rows).toHaveLength(1);
      expect(rows[0].detail).toBe(`${reason}, 100 coins, pi_test_older`);
      expect(reversalLines()).toEqual([
        expect.objectContaining({
          reason,
          paymentIntent: "pi_test_older",
          coins: 100,
          target: "buyer"
        })
      ]);
      expect(stripeSessionsApi.list).toHaveBeenCalledTimes(1);
      expect(stripeSessionsApi.list).toHaveBeenCalledWith({
        payment_intent: "pi_test_older",
        limit: 1
      });
    });

    it("takes back the coins the purchase was credited with, not the coins of today's price for what was paid", async () => {
      await Profile.updateOne(
        { _id: player.profile._id },
        { "coins.bought": 70 }
      );
      // 4900 cents is no price of the shop now; the session says 60 coins were credited.
      listSessions(
        listedSession({
          amount_total: 4900,
          metadata: { username: "buyer", amount: "60" }
        })
      );

      await deliver(reversalEvent(type, "pi_test_older"));

      expect(await coins()).toBe(10);
      expect(
        (await Payment.findOne({ paymentIntent: "pi_test_older" })).coins
      ).toBe(60);
    });

    it("keeps the reversal for the paid event when the listed session is not one the profile was credited for", async () => {
      await Profile.updateOne(
        { _id: player.profile._id },
        { stripeSessions: [] }
      );

      const res = await deliver(reversalEvent(type, "pi_test_older"));

      expect(res.status).toBe(200);
      expect(await coins()).toBe(110);
      expect(await Payment.countDocuments()).toBe(0);
      expect(await PaymentReversal.countDocuments()).toBe(1);
    });

    it("answers 500 and changes nothing when the lookup fails, without logging the key", async () => {
      stripeSessionsApi.list.mockRejectedValue(new Error("stripe down"));

      const res = await deliver(reversalEvent(type, "pi_test_older"));

      expect(res.status).toBe(500);
      expect(await coins()).toBe(110);
      expect(await Payment.countDocuments()).toBe(0);
      expect(await PaymentReversal.countDocuments()).toBe(0);
      expect(JSON.stringify(errorLog.mock.calls)).not.toContain(
        process.env.STRIPE_SECRET_KEY
      );
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringMatching(/payment_session_lookup_failed.*pi_test_older/)
      );
    });
  }
);

describe("a purchase that is both disputed and refunded", () => {
  it("is taken back once", async () => {
    const intent = await buyHundredCoins();

    await deliver(reversalEvent(DISPUTE, intent));
    await deliver(reversalEvent(REFUND, intent));

    expect(await coins()).toBe(10);
  });
});

describe("a partial refund", () => {
  it("keeps the coins", async () => {
    const intent = await buyHundredCoins();

    await deliver(reversalEvent(REFUND, intent, { refunded: false }));

    expect(await coins()).toBe(110);
  });
});
