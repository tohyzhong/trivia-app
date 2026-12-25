import { afterEach, describe, expect, it, vi } from "vitest";
import Profile from "../models/Profile.js";
import { concurrently } from "./helpers/concurrently.js";
import { buy, holding, post, stored } from "./helpers/cosmetics.js";
import { interleave } from "./helpers/interleave.js";

afterEach(() => vi.restoreAllMocks());

describe("POST /api/shop/buy-cosmetic", () => {
  it("takes the earned coins first and adds the item, paying nothing back", async () => {
    const rich = await holding(150, 100);

    const res = await buy(rich, "doomscroll-ring");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ currency: 50, owned: ["doomscroll-ring"] });
    // no XP, level or coins come with a purchase
    expect(await stored(rich)).toEqual({
      coins: { earned: 0, bought: 50 },
      owned: ["doomscroll-ring"],
      progress: undefined
    });
  });

  it("sells nothing to a balance one coin short and says how many are missing", async () => {
    const short = await holding(199, 0);

    const res = await buy(short, "doomscroll-ring");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: "Not enough coins.", missing: 1 });
    expect(await stored(short)).toMatchObject({
      coins: { earned: 199, bought: 0 },
      owned: []
    });
  });

  it("never sells an owned item again, whether or not the coins would cover it", async () => {
    const rich = await holding(400, 0);

    const first = await buy(rich, "doomscroll-ring");
    const retry = await buy(rich, "doomscroll-ring");
    await buy(rich, "npc");
    const broke = await buy(rich, "npc");

    expect(first.status).toBe(200);
    for (const res of [retry, broke]) {
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ message: "Already owned." });
    }
    expect(await stored(rich)).toMatchObject({
      coins: { earned: 0, bought: 0 },
      owned: ["doomscroll-ring", "npc"]
    });
  });

  it.each([
    "level-5",
    "prestige-1",
    "title-100",
    "no-such-item",
    "constructor",
    "__proto__"
  ])("has no %s to sell", async (id) => {
    const rich = await holding(5000, 5000);

    const res = await buy(rich, id);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Unknown item." });
    expect(await stored(rich)).toMatchObject({
      coins: { earned: 5000, bought: 5000 },
      owned: []
    });
  });

  it.each([
    {},
    { id: 5 },
    { id: "x".repeat(41) },
    { id: "doomscroll-ring", price: 1 }
  ])("refuses the body %j", async (body) => {
    const rich = await holding(5000, 0);

    const res = await post(rich, "buy-cosmetic", body);

    expect(res.status).toBe(400);
    expect(await stored(rich)).toMatchObject({
      coins: { earned: 5000, bought: 0 },
      owned: []
    });
  });

  it.each([
    [200, 0, 0],
    [200, 1800, 1800]
  ])(
    "debits once for 10 purchases at once with %i earned and %i bought",
    async (earnedCoins, boughtCoins, left) => {
      const player = await holding(earnedCoins, boughtCoins);

      const results = await concurrently(10, () =>
        buy(player, "doomscroll-ring")
      );

      expect(results.map((res) => res.status).sort()).toEqual([
        200,
        ...Array(9).fill(409)
      ]);
      expect(await stored(player)).toMatchObject({
        coins: { earned: 0, bought: left },
        owned: ["doomscroll-ring"]
      });
    }
  );

  it("sells 20 purchases at once exactly as often as the coins cover", async () => {
    // 400 coins: two of the three 200-coin items.
    const player = await holding(120, 280);
    const ids = ["doomscroll-ring", "lowkey-lime", "npc"];

    const results = await concurrently(20, (i) => buy(player, ids[i % 3]));

    expect(results.filter((res) => res.status === 200)).toHaveLength(2);
    const after = await stored(player);
    expect(after.coins).toEqual({ earned: 0, bought: 0 });
    expect(after.owned).toHaveLength(2);
  });
});

// Coins beyond the price, and coins an older server wrote.
describe("paying for a cosmetic", () => {
  it.each([
    ["earned coins that cover it all", { "coins.bought": 50 }, 300, 100, 50],
    ["coins held only in the older field", { currency: 250 }, 0, 0, 50]
  ])("takes %s", async (_, extra, earned, earnedLeft, boughtLeft) => {
    const rich = await holding(earned, 0);
    // past the model, which no longer declares the older field and would drop it
    await Profile.collection.updateOne(
      { username: rich.username },
      { $set: extra }
    );

    const res = await buy(rich, "doomscroll-ring");

    expect(res.status).toBe(200);
    expect(res.body.currency).toBe(earnedLeft + boughtLeft);
    expect((await stored(rich)).coins).toEqual({
      earned: earnedLeft,
      bought: boughtLeft
    });
  });
});

describe("a top-up that lands while a purchase is refused", () => {
  const topUp = (player) =>
    Profile.updateOne(
      { username: player.username },
      { $inc: { "coins.bought": 500 } }
    );
  const isPurchase = (filter) => filter["cosmetics.owned"] !== undefined;

  it("is spent: the purchase is tried once more", async () => {
    const short = await holding(100, 0);
    interleave("findOneAndUpdate", {
      collection: Profile.collection,
      matches: isPurchase,
      during: () => topUp(short),
      after: true
    });

    const res = await buy(short, "doomscroll-ring");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ currency: 400, owned: ["doomscroll-ring"] });
  });

  it("never leads to a reply that no coins are missing", async () => {
    const short = await holding(100, 0);
    const real = Profile.collection.findOneAndUpdate.bind(Profile.collection);
    let attempt = 0;
    vi.spyOn(Profile.collection, "findOneAndUpdate").mockImplementation(
      async (...args) => {
        if (!isPurchase(args[0])) return real(...args);
        attempt += 1;
        // The coins arrive after the first refusal and are gone again before the second try.
        if (attempt > 1)
          await Profile.updateOne(
            { username: short.username },
            { "coins.bought": 0 }
          );
        const result = await real(...args);
        if (attempt === 1) await topUp(short);
        return result;
      }
    );

    const res = await buy(short, "doomscroll-ring");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: "Not enough coins.", missing: 1 });
    expect((await stored(short)).owned).toEqual([]);
  });
});

describe("the limit on changing cosmetics", () => {
  const takeOff = (player) =>
    post(player, "equip-cosmetic", { kind: "frame", id: null });

  // 60 a minute, counted for each account over buying and wearing together.
  it("stops an account after 60 changes, and only that account", async () => {
    const busy = await holding(5000, 0);
    const other = await holding(400, 0);
    for (let i = 0; i < 59; i += 1) await takeOff(busy);
    await buy(busy, "doomscroll-ring");

    const bought = await buy(busy, "npc");
    const worn = await takeOff(busy);

    for (const res of [bought, worn]) {
      expect(res.status).toBe(429);
      expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
    }
    expect((await stored(busy)).owned).toEqual(["doomscroll-ring"]);
    expect((await buy(other, "npc")).status).toBe(200);
  });
});
