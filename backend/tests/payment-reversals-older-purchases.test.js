import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import Payment from "../models/Payment.js";
import PaymentReversal from "../models/PaymentReversal.js";
import Profile from "../models/Profile.js";
import {
  deliver,
  reversalEvent,
  stripeSessionsApi
} from "./helpers/stripeWebhook.js";
import { createUser } from "./helpers/users.js";

// A purchase credited before payments were recorded: 100 coins, listed on the profile by its
// session id only.
const SESSION = "cs_test_older";
const INTENT = "pi_test_older";

let player;

const listedSession = (overrides = {}) => ({
  id: SESSION,
  payment_intent: INTENT,
  amount_total: 149,
  currency: "sgd",
  client_reference_id: String(player.profile._id),
  metadata: { username: "buyer" },
  ...overrides
});
const listSessions = (session) =>
  stripeSessionsApi.list.mockResolvedValue({ data: [session] });

beforeEach(async () => {
  player = await createUser({
    username: "buyer",
    profile: { coins: { bought: 110 }, stripeSessions: [SESSION] }
  });
  vi.spyOn(stripeSessionsApi, "list").mockImplementation(async () => ({
    data: [listedSession()]
  }));
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const coins = async () =>
  (await Profile.findById(player.profile._id)).coins.bought;
const reversalRows = () =>
  AuditLog.countDocuments({ action: "payment_reversed" });

describe("a dispute of an older purchase that no account can be shown to hold", () => {
  it.each([
    [
      "its session has no metadata",
      async () => listSessions(listedSession({ metadata: null }))
    ],
    [
      "the account it was credited to is gone",
      async () => {
        await Profile.deleteOne({ _id: player.profile._id });
      }
    ],
    [
      "the profile has no list of sessions",
      async () => {
        await Profile.collection.updateOne(
          { _id: player.profile._id },
          { $unset: { stripeSessions: "" } }
        );
      }
    ]
  ])(
    "is acknowledged and kept for the paid event when %s",
    async (_case, arrange) => {
      await arrange();

      const res = await deliver(
        reversalEvent("charge.dispute.created", INTENT)
      );

      expect(res.status).toBe(200);
      expect(await Payment.countDocuments()).toBe(0);
      expect(
        await PaymentReversal.findOne({ paymentIntent: INTENT }).lean()
      ).toMatchObject({ status: "disputed", reason: "dispute" });
    }
  );
});

describe("a refund of an older purchase", () => {
  it("writes nothing when its audit row cannot be written, and takes the coins back on the redelivery", async () => {
    const event = reversalEvent("charge.refunded", INTENT);
    vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

    const first = await deliver(event);

    expect(first.status).toBe(500);
    expect(await coins()).toBe(110);
    expect(await Payment.countDocuments()).toBe(0);
    expect(await PaymentReversal.countDocuments()).toBe(0);

    const second = await deliver(event);

    expect(second.status).toBe(200);
    expect(await coins()).toBe(10);
    expect(await reversalRows()).toBe(1);
  });

  it("is taken back once when a second delivery finishes while the first is still looking it up", async () => {
    const event = reversalEvent("charge.refunded", INTENT);
    let second;
    stripeSessionsApi.list.mockImplementationOnce(async () => {
      second = await deliver(event);
      return { data: [listedSession()] };
    });

    const first = await deliver(event);

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(await coins()).toBe(10);
    expect(await Payment.countDocuments()).toBe(1);
    expect(await reversalRows()).toBe(1);
    // Taken back, so nothing is left waiting for a paid event.
    expect(await PaymentReversal.countDocuments()).toBe(0);
  });
});
