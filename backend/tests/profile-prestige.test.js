import { afterEach, describe, expect, it, vi } from "vitest";
import { grantXp } from "../game/settlement.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { concurrently } from "./helpers/concurrently.js";
import { socketFake, unreachable } from "./helpers/fakes.js";
import { interleave } from "./helpers/interleave.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const NOON = new Date("2026-03-01T12:00:00Z");

afterEach(() => vi.restoreAllMocks());

const account = (progress, { profile, ...user } = {}) =>
  createUser({
    username: "climber",
    profile: { ...(progress && { progress }), ...profile },
    ...user
  });

const prestige = (player, body = {}) =>
  request.post("/api/profile/prestige").set("Cookie", player.cookie).send(body);

const stored = () => Profile.collection.findOne({ username: "climber" });

const balancesSent = () =>
  socketFake.emitted.filter(({ event }) => event === "updateCurrency");

describe("taking a prestige", () => {
  it("starts again at level 1 with the XP left over, and pays its rewards", async () => {
    const player = await account({
      level: 50,
      xp: 1300,
      prestige: 0,
      day: "2026-03-01",
      questionsToday: 30,
      v: 4
    });

    const res = await prestige(player);

    // The 1,300 XP left climb 100 + 125 + ... + 250 = 1,225: level 8 with 75, at 7 x 25 coins on
    // top of the 500 of the prestige.
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      level: 8,
      xp: 75,
      xpToNext: 275,
      prestige: 1,
      currency: 675,
      coins: 675,
      unlocks: ["prestige-1", "level-5"]
    });
    const profile = await stored();
    expect(profile.progress).toEqual({
      level: 8,
      xp: 75,
      prestige: 1,
      day: "2026-03-01",
      questionsToday: 30,
      v: 5
    });
    expect(profile.coins).toEqual({ earned: 675, bought: 0 });
    expect(profile.cosmetics.owned).toEqual(["prestige-1", "level-5"]);
    expect(balancesSent()).toEqual([
      { room: "user:climber", event: "updateCurrency", payload: 675 }
    ]);

    // The fourth match of that day: 50 XP at full rate, times 1.5, and no second first-match 50.
    const next = await grantXp(
      "climber",
      "next",
      { answered: 10, total: 10, correct: 6 },
      NOON
    );
    expect(next.xp.gained).toBe(75);
  });
});

// The reply says what was paid, which the balance alone does not.
describe("the coins a prestige pays", () => {
  it.each([
    // 100 + 125 + ... + 250 = 1,225 of the 1,250: level 8, 7 x 25 coins and the 500.
    [
      { prestige: 1, level: 65, xp: 1250 },
      { level: 8, xp: 25, xpToNext: 275, coins: 675 }
    ],
    // Levels 1 to 9 cost 1,800: 8 x 25, the 250 of level 10 and the 500.
    [
      { prestige: 9, level: 185, xp: 1800 },
      { level: 10, xp: 0, xpToNext: 325, coins: 950 }
    ]
  ])("are all in the reply for %j", async (progress, reward) => {
    const player = await account(
      { ...progress, v: 1 },
      { profile: { coins: { earned: 40, bought: 60 } } }
    );

    const res = await prestige(player);

    expect(res.body).toMatchObject({
      ...reward,
      currency: reward.coins + 100
    });
  });
});

// The screen copies none of the ladder: the profile says all it shows.
describe("the ladder a profile shows", () => {
  const next = (number, level, xpMultiplier, levelAfter) => ({
    number,
    level,
    coins: 500,
    xpMultiplier,
    levelAfter
  });

  // Prestige k needs level 50 + 15 x (k - 1) and counts XP 1 + 0.5 x k times; ten is the last.
  it.each([
    [0, 1, next(1, 50, 1.5, 65)],
    [1, 1.5, next(2, 65, 2, 80)],
    [9, 5.5, next(10, 185, 6, null)],
    [10, 6, null]
  ])(
    "after %s prestiges counts XP x%s and offers the next one",
    async (done, xpMultiplier, nextPrestige) => {
      const player = await account({ level: 3, prestige: done });

      const res = await request
        .get("/api/profile/climber")
        .set("Cookie", player.cookie);

      expect(res.body).toMatchObject({ xpMultiplier, nextPrestige });
    }
  );
});

// Others read the badge off the lobby, so it cannot wait for that lobby's next match.
describe("the badge in the lobbies of a player who takes a prestige", () => {
  const seat = { ready: false, profilePicture: "", level: 50, prestige: 0 };
  const lobby = (lobbyId, members) =>
    Lobby.collection.insertOne({
      lobbyId,
      host: `host-${lobbyId}`,
      gameState: { phase: "LOBBY" },
      players: Object.fromEntries(
        members.map((name) => [name, { ...seat, equipped: {} }])
      )
    });
  const playersOf = async (lobbyId) =>
    (await Lobby.collection.findOne({ lobbyId })).players;

  it("is the new one, and the room is told; no other lobby is touched", async () => {
    const player = await account(
      { level: 50, xp: 1300, prestige: 0, v: 1 },
      { profile: { cosmetics: { equipped: { title: "level-10" } } } }
    );
    await lobby("WITH", ["other", "climber"]);
    await lobby("LEFT", ["other"]);
    socketFake.reset();

    await prestige(player);

    const badge = { level: 8, prestige: 1, equipped: { title: "level-10" } };
    expect((await playersOf("WITH")).climber).toEqual({ ...seat, ...badge });
    expect((await playersOf("WITH")).other.level).toBe(50);
    expect(Object.keys(await playersOf("LEFT"))).toEqual(["other"]);
    const frames = socketFake.emitted.filter(
      ({ event }) => event === "updateUsers"
    );
    expect(frames.map(({ room }) => room)).toEqual(["WITH"]);
    expect(frames[0].payload.players.climber).toMatchObject(badge);
  });
});

describe("the level a prestige needs", () => {
  it.each([
    { prestige: 0, level: 49 },
    { prestige: 1, level: 64 },
    { prestige: 9, level: 184 }
  ])(
    "refuses level $level after $prestige prestiges and changes nothing",
    async (progress) => {
      const player = await account({ ...progress, xp: 10, v: 1 });
      const before = await stored();

      const res = await prestige(player);

      expect(res.status).toBe(409);
      expect(res.body).toEqual({ message: "Not ready to prestige." });
      expect(await stored()).toEqual(before);
      expect(balancesSent()).toEqual([]);
    }
  );

  it("refuses an account that has earned no XP yet", async () => {
    const player = await account();

    const res = await prestige(player);

    expect(res.status).toBe(409);
    expect((await stored()).progress).toBeUndefined();
  });

  // 500 XP climb 100 + 125 + 150 to level 4 with 125: 3 x 25 coins on the 500.
  it.each([
    {
      done: 0,
      level: 50,
      xp: 0,
      reply: { level: 1, xp: 0, xpToNext: 100, currency: 500, coins: 500 },
      unlocks: ["prestige-1"]
    },
    {
      done: 1,
      level: 65,
      xp: 500,
      reply: { level: 4, xp: 125, xpToNext: 175, currency: 575, coins: 575 },
      unlocks: ["prestige-2"]
    },
    {
      done: 9,
      level: 185,
      xp: 0,
      reply: { level: 1, xp: 0, xpToNext: 100, currency: 500, coins: 500 },
      unlocks: ["prestige-10"]
    }
  ])(
    "allows level $level after $done prestiges",
    async ({ done, level, xp, reply, unlocks }) => {
      const player = await account({ level, xp, prestige: done, v: 1 });

      const res = await prestige(player);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ...reply, prestige: done + 1, unlocks });
    }
  );

  it("takes a prestige over stored progress that has no version yet", async () => {
    const player = await account({ level: 50, xp: 0, prestige: 0 });
    expect((await stored()).progress.v).toBeUndefined();

    const res = await prestige(player);

    expect(res.status).toBe(200);
    expect((await stored()).progress).toMatchObject({
      level: 1,
      prestige: 1,
      v: 1
    });
  });

  it("refuses any level after the last prestige", async () => {
    const player = await account({ level: 400, xp: 0, prestige: 10, v: 1 });
    const before = await stored();

    const res = await prestige(player);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Already at the highest prestige." });
    expect(await stored()).toEqual(before);
  });

  it.each([-1, 1.5])(
    "writes nothing over a stored prestige of %s, which the rules refuse",
    async (done) => {
      const player = await account({ level: 200, xp: 0, prestige: done, v: 1 });
      const before = await stored();

      const res = await prestige(player);

      expect(res.status).toBe(409);
      expect(await stored()).toEqual(before);
    }
  );
});

describe("who may prestige", () => {
  const ready = { level: 50, xp: 0, prestige: 0, v: 1 };

  it.each([
    ["a game-banned account", { gameBan: true }],
    ["an unverified account", { verified: false }]
  ])("refuses %s and changes nothing", async (_, state) => {
    const player = await account(ready, state);
    const before = await stored();

    const res = await prestige(player);

    expect(res.status).toBe(403);
    expect(await stored()).toEqual(before);
  });

  it("refuses a request that names anything", async () => {
    const player = await account(ready);
    const before = await stored();

    const res = await prestige(player, { prestige: 10 });

    expect(res.status).toBe(400);
    expect(await stored()).toEqual(before);
  });
});

describe("a prestige that meets another write", () => {
  const ready = { level: 50, xp: 0, prestige: 0, v: 3 };

  it("is taken once by 10 requests at once", async () => {
    const player = await account(ready);

    const replies = await concurrently(10, () => prestige(player));

    expect(replies.map((res) => res.status).sort()).toEqual([
      200,
      ...Array(9).fill(409)
    ]);
    const profile = await stored();
    expect(profile.progress).toMatchObject({ level: 1, prestige: 1, v: 4 });
    expect(profile.coins.earned).toBe(500);
  });

  it("keeps the XP of a match settled between its read and its write", async () => {
    const player = await account(ready);
    interleave("findOneAndUpdate", {
      collection: Profile.collection,
      matches: (_filter, update) => update.$set?.["progress.prestige"] === 1,
      during: () =>
        grantXp(
          "climber",
          "late",
          { answered: 10, total: 10, correct: 6 },
          NOON
        )
    });

    const res = await prestige(player);

    // The match's 100 XP stay in level 50 (1,325 to the next), then carry into level 2.
    expect(res.status).toBe(200);
    const profile = await stored();
    expect(profile.progress).toEqual({
      level: 2,
      xp: 0,
      prestige: 1,
      day: "2026-03-01",
      questionsToday: 10,
      v: 5
    });
    expect(profile.coins.earned).toBe(525);
    expect(profile.settledKeys).toEqual(["late"]);
  });

  it("gives up after 10 writes that miss and pays nothing", async () => {
    const player = await account(ready);
    const writes = vi
      .spyOn(Profile.collection, "findOneAndUpdate")
      .mockResolvedValue(null);
    const before = await stored();

    const res = await prestige(player);

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ message: "Try again." });
    expect(writes).toHaveBeenCalledTimes(10);
    expect(await stored()).toEqual(before);
  });
});

describe("a balance update that cannot be sent", () => {
  it("still reports the prestige that was taken", async () => {
    const player = await account({ level: 50, xp: 0, prestige: 0, v: 1 });
    socketFake.live = unreachable;
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await prestige(player);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ prestige: 1, currency: 500 });
  });
});

describe("the balance a prestige reports", () => {
  it("counts coins still held under the old field", async () => {
    const player = await account(
      { level: 50, xp: 0, prestige: 0, v: 1 },
      { profile: { coins: { earned: 7, bought: 3 } } }
    );
    await Profile.collection.updateOne(
      { username: "climber" },
      { $set: { currency: 20 } }
    );

    const res = await prestige(player);

    expect(res.body.currency).toBe(530);
  });
});
