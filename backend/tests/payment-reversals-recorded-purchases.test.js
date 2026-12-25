import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import Payment from "../models/Payment.js";
import PaymentReversal from "../models/PaymentReversal.js";
import Profile from "../models/Profile.js";
import { heldReversal } from "../utils/paymentReversals.js";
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

const coins = async () =>
  (await Profile.findById(player.profile._id)).coins.bought;
const paymentOf = (event) =>
  Payment.findOne({ paymentIntent: event.data.object.payment_intent }).lean();

describe("a reversal that arrives before its paid event, with another purchase on record", () => {
  it.each([
    ["charge.refunded", "refunded"],
    ["charge.dispute.created", "disputed"]
  ])(
    "%s still holds, so the later credit adds no coins",
    async (type, status) => {
      await deliver(sessionEvent(player));
      const paid = sessionEvent(player);

      await deliver(reversalEvent(type, paid.data.object.payment_intent));
      await deliver(paid);

      expect(await coins()).toBe(110);
      expect((await paymentOf(paid)).status).toBe(status);
    }
  );
});

describe("a refund of a purchase whose profile is gone", () => {
  it("is recorded against the profile id, with one audit row", async () => {
    const paid = sessionEvent(player);
    await deliver(paid);
    await Profile.deleteOne({ _id: player.profile._id });

    const res = await deliver(
      reversalEvent("charge.refunded", paid.data.object.payment_intent)
    );

    expect(res.status).toBe(200);
    expect((await paymentOf(paid)).status).toBe("refunded");
    const rows = await AuditLog.find({ action: "payment_reversed" }).lean();
    expect(rows.map(({ target }) => target)).toEqual([
      String(player.profile._id)
    ]);
  });
});

describe("a credit whose record of the payment intent collides with another write", () => {
  // The next write of the record fails on the unique payment intent.
  const collide = () => {
    const collision = Object.assign(new Error("E11000 duplicate key"), {
      code: 11000
    });
    vi.spyOn(PaymentReversal, "findOneAndUpdate").mockReturnValueOnce({
      lean: () => Promise.reject(collision)
    });
    return collision;
  };

  it("says the record was written meanwhile and keeps the database error as its cause", async () => {
    const collision = collide();

    await expect(heldReversal(undefined, "pi_held")).rejects.toMatchObject({
      message: expect.stringContaining("written meanwhile"),
      cause: collision
    });
  });

  it("fails the delivery instead of counting as already credited, and the redelivery credits once", async () => {
    const paid = sessionEvent(player);
    collide();

    const first = await deliver(paid);

    expect(first.status).toBe(500);
    expect(await coins()).toBe(10);
    expect(await Payment.countDocuments()).toBe(0);

    await deliver(paid);

    expect(await coins()).toBe(110);
  });
});
