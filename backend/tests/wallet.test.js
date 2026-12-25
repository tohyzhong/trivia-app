import { afterEach, describe, expect, it, vi } from "vitest";
import { settleMatch } from "../game/settlement.js";
import { BALANCE_EXPR, spendStages } from "../game/wallet.js";
import Profile from "../models/Profile.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { NOW, lobby as finishedLobby } from "./helpers/settlementLobby.js";
import { balancesOf, setBalances } from "./helpers/balances.js";
import { concurrently } from "./helpers/concurrently.js";
import {
  deliver,
  reversalEvent,
  sessionEvent
} from "./helpers/stripeWebhook.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

afterEach(() => vi.restoreAllMocks());

// A profile written partly by a server that still knows only `currency`: 7 + 3 + 20 = 30.
const MIXED = { coins: { earned: 7, bought: 3 }, currency: 20 };

async function userWith(balances, options) {
  const user = await createUser(options);
  await setBalances(user.username, balances);
  return user;
}

describe("the spendable balance is the sum of both balances and the old field", () => {
  it.each([
    ["all three", MIXED, 30],
    ["the old field alone", { currency: 120 }, 120],
    ["the two balances alone", { coins: { earned: 30, bought: 25 } }, 55],
    ["none", {}, 0]
  ])("on the lobby check, with %s", async (_label, balances, total) => {
    const player = await userWith(balances);

    const res = await request
      .get("/api/lobby/check")
      .set("Cookie", player.cookie);

    expect(res.body.currency).toBe(total);
  });

  it("in the reply that creates a lobby", async () => {
    await createLobby({ members: 1 }); // stores the questions a lobby needs
    const host = await userWith(MIXED);

    const res = await request
      .post("/api/lobby/create")
      .set("Cookie", host.cookie)
      .send({ gameType: "solo-classic" });

    expect(res.body.currency).toBe(30);
  });

  it("on the profile route, for the owner and for another player", async () => {
    const owner = await userWith(MIXED, { username: "owner" });
    const other = await createUser();

    for (const viewer of [owner, other]) {
      const res = await request
        .get("/api/profile/owner")
        .set("Cookie", viewer.cookie);

      expect(res.body.currency).toBe(30);
    }
  });

  it("in what a settlement reports as credited", async () => {
    await userWith(MIXED, { username: "racer" });

    const credited = await settleMatch(
      finishedLobby({
        roster: ["racer"],
        playerStates: { racer: { score: 300 } }
      }),
      NOW
    );

    // 30 held, 3 won.
    expect(credited).toMatchObject([{ username: "racer", currency: 33 }]);
  });

  it("is what a filter on the expression compares", async () => {
    await userWith(MIXED, { username: "racer" });
    const atLeast = (coins) =>
      Profile.collection.countDocuments({
        username: "racer",
        $expr: { $gte: [BALANCE_EXPR, coins] }
      });

    expect([await atLeast(30), await atLeast(31)]).toEqual([1, 0]);
  });
});

const buyPowerup = (player) =>
  request
    .post("/api/shop/buy-powerup")
    .set("Cookie", player.cookie)
    .send({ powerupName: "Hint Boost" });

const hintBoosts = async (username) =>
  (await Profile.findOne({ username }).lean()).powerups.hintBoosts;

describe("spending takes earned coins first, then bought ones", () => {
  // The same update a purchase makes, at prices no route sells.
  const spend = (username, price) =>
    Profile.collection.updateOne(
      { username, $expr: { $gte: [BALANCE_EXPR, price] } },
      spendStages(price)
    );

  it.each([
    [40, { earned: 0, bought: 15 }],
    [20, { earned: 10, bought: 25 }],
    [55, { earned: 0, bought: 0 }],
    [60, { earned: 30, bought: 25 }]
  ])("a price of %i from 30 earned and 25 bought", async (price, left) => {
    await userWith({ coins: { earned: 30, bought: 25 } }, { username: "a" });

    await spend("a", price);

    expect(await balancesOf("a")).toEqual({ coins: left });
  });

  it.each([
    [{ coins: { earned: 30, bought: 25 } }, { earned: 0, bought: 15 }],
    // The older field is folded into the bought coins before anything is taken.
    [
      { coins: { earned: 10, bought: 5 }, currency: 100 },
      { earned: 0, bought: 75 }
    ],
    [{ currency: 100 }, { earned: 0, bought: 60 }]
  ])("through a power-up purchase from %j", async (balances, left) => {
    const player = await userWith(balances);

    const res = await buyPowerup(player);

    expect(res.status).toBe(200);
    expect(res.body.currency).toBe(left.earned + left.bought);
    expect(await balancesOf(player.username)).toEqual({ coins: left });
    expect(await hintBoosts(player.username)).toBe(1);
  });

  it("refuses a purchase the whole balance does not cover and changes nothing", async () => {
    const balances = { coins: { earned: 30, bought: 9 } };
    const player = await userWith(balances);

    const res = await buyPowerup(player);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: "Not enough currency." });
    expect(await balancesOf(player.username)).toEqual(balances);
    expect(await hintBoosts(player.username)).toBe(0);
  });

  it("sells 20 purchases at once exactly as often as the coins cover", async () => {
    // 200 coins: five power-ups of 40.
    const player = await userWith({ coins: { earned: 120, bought: 80 } });

    const results = await concurrently(20, () => buyPowerup(player));

    expect(results.filter((res) => res.status === 200)).toHaveLength(5);
    expect(await balancesOf(player.username)).toEqual({
      coins: { earned: 0, bought: 0 }
    });
    expect(await hintBoosts(player.username)).toBe(5);
  });
});

describe("where coins land", () => {
  it("adds purchased coins to the bought balance", async () => {
    const player = await userWith({ coins: { earned: 7, bought: 3 } });

    await deliver(sessionEvent(player));

    expect(await balancesOf(player.username)).toEqual({
      coins: { earned: 7, bought: 103 }
    });
  });

  it.each([
    [{ coins: { earned: 8, bought: 60 } }, { earned: 8, bought: 0 }],
    // The older field is folded in first, so it is refunded like any bought coin.
    [
      { coins: { earned: 8, bought: 60 }, currency: 70 },
      { earned: 8, bought: 30 }
    ]
  ])(
    "takes a refunded purchase from the bought coins only, from %j",
    async (balances, left) => {
      vi.spyOn(console, "info").mockImplementation(() => {});
      const player = await userWith({ coins: { earned: 0, bought: 0 } });
      const paid = sessionEvent(player);
      await deliver(paid);
      await setBalances(player.username, balances);

      await deliver(
        reversalEvent("charge.refunded", paid.data.object.payment_intent)
      );

      expect(await balancesOf(player.username)).toEqual({ coins: left });
    }
  );

  it("refunds 100 bought coins in full after a power-up took the earned ones", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const player = await userWith({ coins: { earned: 0, bought: 0 } });
    const paid = sessionEvent(player);
    await deliver(paid); // bought 100
    await setBalances(player.username, {
      coins: { earned: 40, bought: 100 }
    });

    await buyPowerup(player);
    await deliver(
      reversalEvent("charge.refunded", paid.data.object.payment_intent)
    );

    // The 40-coin power-up takes all 40 earned coins and no bought one: {0, 100}. The refund of
    // 100 then leaves {0, 0}. Had the power-up taken bought coins first, 40 earned would remain.
    expect(await balancesOf(player.username)).toEqual({
      coins: { earned: 0, bought: 0 }
    });
    expect(await hintBoosts(player.username)).toBe(1);
  });

  it.each([
    [{ coins: { earned: 7, bought: 3 } }, { coins: { earned: 10, bought: 3 } }],
    // The older field stays for the next spend, refund or split to fold in.
    [{ currency: 10 }, { coins: { earned: 3 }, currency: 10 }]
  ])(
    "adds match coins to the earned balance, from %j",
    async (before, after) => {
      await userWith(before, { username: "racer" });

      await settleMatch(
        finishedLobby({
          roster: ["racer"],
          playerStates: { racer: { score: 300 } }
        }),
        NOW
      );

      // 3 coins won.
      expect(await balancesOf("racer")).toEqual(after);
    }
  );
});

describe("the two balances on the profile route", () => {
  const view = (viewer) =>
    request.get("/api/profile/owner").set("Cookie", viewer.cookie);

  it.each([
    ["a leftover old field", MIXED, { earned: 7, bought: 23 }],
    ["the old field alone", { currency: 120 }, { earned: 0, bought: 120 }]
  ])(
    "are shown to the owner and staff as the split will store them, with %s",
    async (_label, balances, coins) => {
      const owner = await userWith(balances, { username: "owner" });
      const staffer = await createUser({ role: "admin" });
      const other = await createUser();

      for (const viewer of [owner, staffer]) {
        const res = await view(viewer);

        expect(res.body.coins).toEqual(coins);
        expect(res.body.currency).toBe(coins.earned + coins.bought);
      }
      expect((await view(other)).body).not.toHaveProperty("coins");
      // Reading writes nothing.
      expect(await balancesOf("owner")).toEqual(balances);
    }
  );
});
