import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import Profile from "../models/Profile.js";
import { concurrently } from "./helpers/concurrently.js";
import {
  deliver,
  sessionEvent as paidSession,
  stripeSessionsApi
} from "./helpers/stripeWebhook.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

let player;
let errorLog;
let warnLog;

beforeEach(async () => {
  player = await createUser({
    username: "buyer",
    profile: { coins: { bought: 10 } }
  });
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  warnLog = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const sessionEvent = (overrides, options) =>
  paidSession(player, overrides, options);

const coins = async () =>
  (await Profile.findById(player.profile._id)).coins.bought;

describe("POST /api/shop/webhook", () => {
  it("credits the price-table coins for a paid session", async () => {
    const res = await deliver(sessionEvent());

    expect(res.status).toBe(200);
    expect(await coins()).toBe(110);
  });

  it("credits a retried event once", async () => {
    const event = sessionEvent();

    const first = await deliver(event);
    const second = await deliver(event);

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(await coins()).toBe(110);
  });

  it("credits two different sessions for the same user each once", async () => {
    await deliver(sessionEvent());
    await deliver(sessionEvent());

    expect(await coins()).toBe(210);
  });

  it("credits a session once when two event types report it", async () => {
    const completed = sessionEvent({ id: "cs_test_shared" });
    const async = {
      ...sessionEvent({ id: "cs_test_shared" }),
      type: "checkout.session.async_payment_succeeded"
    };

    await deliver(completed);
    await deliver(async);

    expect(await coins()).toBe(110);
  });

  it("credits a paid session once however many newer purchases came after it", async () => {
    const old = sessionEvent();
    await deliver(old);
    for (let i = 0; i < 60; i++) await deliver(sessionEvent());

    const redelivered = await deliver(old);

    expect(redelivered.status).toBe(200);
    expect(await coins()).toBe(10 + 61 * 100);
  });

  it("does not credit again a session the profile's earlier session list already holds", async () => {
    await Profile.updateOne(
      { _id: player.profile._id },
      { stripeSessions: ["cs_test_credited_before"] }
    );

    const res = await deliver(sessionEvent({ id: "cs_test_credited_before" }));

    expect(res.status).toBe(200);
    expect(await coins()).toBe(10);
  });

  it("credits a paid event delivered many times at once only once", async () => {
    const event = sessionEvent();

    const results = await concurrently(8, () => deliver(event));

    expect(results.map((res) => res.status)).toEqual(Array(8).fill(200));
    expect(await coins()).toBe(110);
  });

  it("credits the profile named in metadata when the session has no client reference", async () => {
    const event = sessionEvent({ client_reference_id: undefined });

    await deliver(event);
    await deliver(event);

    expect(await coins()).toBe(110);
  });

  it("credits the amount paid, not the amount in client-set metadata", async () => {
    const res = await deliver(
      sessionEvent({ metadata: { username: player.username, amount: "1000" } })
    );

    expect(res.status).toBe(200);
    expect(await coins()).toBe(110);
  });

  it("credits an asynchronous payment once it succeeds", async () => {
    const event = {
      ...sessionEvent(),
      type: "checkout.session.async_payment_succeeded"
    };

    await deliver(event);

    expect(await coins()).toBe(110);
  });
});

describe("POST /api/shop/webhook with events that must not credit", () => {
  it.each([
    ["a missing amount", { amount_total: undefined }],
    ["an amount not in the price table", { amount_total: 1 }],
    ["a currency other than the shop's", { currency: "usd" }]
  ])(
    "acknowledges, logs the session id and credits nothing for %s",
    async (_name, overrides) => {
      const res = await deliver(
        sessionEvent({ id: "cs_test_odd", ...overrides })
      );

      expect(res.status).toBe(200);
      expect(await coins()).toBe(10);
      expect(errorLog.mock.calls.flat().join(" ")).toContain("cs_test_odd");
    }
  );

  it("acknowledges and ignores an unpaid session", async () => {
    const res = await deliver(sessionEvent({ payment_status: "unpaid" }));

    expect(res.status).toBe(200);
    expect(await coins()).toBe(10);
  });

  it("acknowledges and ignores a session the shop did not create", async () => {
    const res = await deliver(
      sessionEvent({ metadata: {}, client_reference_id: null })
    );

    expect(res.status).toBe(200);
    expect(await coins()).toBe(10);
  });
});

describe("POST /api/shop/webhook key mode", () => {
  it.each([
    ["a live event for a test key", "sk_test_dummy", true],
    ["a test event for a live key", "sk_live_dummy", false],
    ["a test event for a restricted live key", "rk_live_dummy", false]
  ])("acknowledges, warns and ignores %s", async (_name, key, livemode) => {
    vi.stubEnv("STRIPE_SECRET_KEY", key);

    const res = await deliver(
      sessionEvent({ id: "cs_test_mode" }, { livemode })
    );

    expect(res.status).toBe(200);
    expect(await coins()).toBe(10);
    expect(warnLog.mock.calls.flat().join(" ")).toContain("cs_test_mode");
  });

  it("credits a live event for a restricted live key", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "rk_live_dummy");

    await deliver(sessionEvent({}, { livemode: true }));

    expect(await coins()).toBe(110);
  });
});

describe("POST /api/shop/webhook with unknown profiles and bad signatures", () => {
  it("logs the session id for a refund when the metadata username has no profile", async () => {
    const res = await deliver(
      sessionEvent({
        id: "cs_test_legacy_orphan",
        client_reference_id: undefined,
        metadata: { username: "nobody" }
      })
    );

    expect(res.status).toBe(200);
    expect(errorLog.mock.calls.flat().join(" ")).toContain(
      "cs_test_legacy_orphan"
    );
  });

  it("logs the session id for a refund when the profile does not exist", async () => {
    const res = await deliver(
      sessionEvent({
        id: "cs_test_orphan",
        client_reference_id: String(new mongoose.Types.ObjectId())
      })
    );

    expect(res.status).toBe(200);
    expect(errorLog.mock.calls.flat().join(" ")).toContain("cs_test_orphan");
    expect(await coins()).toBe(10);
  });

  it("rejects an event signed with the wrong secret", async () => {
    const res = await deliver(sessionEvent(), { secret: "whsec_other" });

    expect(res.status).toBe(400);
    expect(await coins()).toBe(10);
  });

  it("rejects an unsigned request", async () => {
    const res = await request
      .post("/api/shop/webhook")
      .set("content-type", "application/json")
      .send(JSON.stringify(sessionEvent()));

    expect(res.status).toBe(400);
    expect(await coins()).toBe(10);
  });
});

describe("POST /api/shop/create-checkout-session", () => {
  let create;

  beforeEach(() => {
    create = vi
      .spyOn(stripeSessionsApi, "create")
      .mockResolvedValue({ url: "https://pay.example.test/s" });
  });

  const checkout = (amount) =>
    request
      .post("/api/shop/create-checkout-session")
      .set("Cookie", player.cookie)
      .send({ amount });

  it("tags the Stripe session with the profile id and the server price", async () => {
    const res = await checkout(500);

    expect(res.status).toBe(200);
    expect(res.body.url).toBe("https://pay.example.test/s");
    const params = create.mock.calls[0][0];
    expect(params.client_reference_id).toBe(String(player.profile._id));
    expect(params.line_items[0].price_data.unit_amount).toBe(499);
    expect(params.line_items[0].price_data.currency).toBe("sgd");
  });

  it("copies the buyer and the coins onto the payment and expires the session in about 30 minutes", async () => {
    const before = Math.floor(Date.now() / 1000);

    await checkout(500);

    const params = create.mock.calls[0][0];
    expect(params.payment_intent_data.metadata).toEqual({
      username: player.username,
      amount: 500
    });
    // Stripe refuses a session that expires less than 30 minutes after it is created.
    expect(params.expires_at).toBeGreaterThanOrEqual(before + 30 * 60);
    expect(params.expires_at).toBeLessThanOrEqual(before + 35 * 60);
  });

  it("allows 5 checkouts an hour per account and answers the 6th with 429", async () => {
    for (let i = 0; i < 5; i++) expect((await checkout(100)).status).toBe(200);

    const sixth = await checkout(100);

    expect(sixth.status).toBe(429);
    expect(sixth.headers["retry-after"]).toBeDefined();
    expect(create).toHaveBeenCalledTimes(5);
  });

  it("does not count a checkout that Stripe failed against the hourly allowance", async () => {
    create.mockRejectedValue(new Error("Stripe is down"));
    for (let i = 0; i < 5; i++) expect((await checkout(100)).status).toBe(500);
    create.mockResolvedValue({ url: "https://pay.example.test/s" });

    const next = await checkout(100);

    expect(next.status).toBe(200);
  });

  it("refuses an unverified account with 403 and creates no session", async () => {
    const stranger = await createUser({ verified: false });

    const res = await request
      .post("/api/shop/create-checkout-session")
      .set("Cookie", stranger.cookie)
      .send({ amount: 100 });

    expect(res.status).toBe(403);
    expect(create).not.toHaveBeenCalled();
  });

  it("returns 404 and creates no session when the profile is missing", async () => {
    await Profile.deleteOne({ _id: player.profile._id });

    const res = await checkout(100);

    expect(res.status).toBe(404);
    expect(create).not.toHaveBeenCalled();
  });
});
