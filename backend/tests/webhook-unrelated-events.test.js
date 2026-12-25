import { describe, expect, it } from "vitest";
import Profile from "../models/Profile.js";
import {
  deliver,
  reversalEvent,
  sessionEvent
} from "./helpers/stripeWebhook.js";
import { createUser } from "./helpers/users.js";

const profileOf = ({ username }) => Profile.findOne({ username }).lean();

describe("the payment webhook", () => {
  it("takes no coins back for an event that is neither a refund nor a dispute", async () => {
    const buyer = await createUser();
    const paid = sessionEvent(buyer);
    await deliver(paid);

    const res = await deliver(
      reversalEvent("charge.succeeded", paid.data.object.payment_intent)
    );

    expect(res.status).toBe(200);
    expect((await profileOf(buyer)).coins.bought).toBe(100);
  });

  it("acknowledges a paid session that carries no metadata and credits nothing", async () => {
    const buyer = await createUser();

    const res = await deliver(sessionEvent(buyer, { metadata: null }));

    expect(res.status).toBe(200);
    expect((await profileOf(buyer)).coins.bought).toBe(0);
  });

  it("credits an account stored without a list of credited sessions", async () => {
    const buyer = await createUser();
    await Profile.collection.updateOne(
      { username: buyer.username },
      { $unset: { stripeSessions: 1 } }
    );

    const res = await deliver(sessionEvent(buyer));

    expect(res.status).toBe(200);
    expect((await profileOf(buyer)).coins.bought).toBe(100);
  });
});
