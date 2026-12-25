import { afterEach, describe, expect, it, vi } from "vitest";
import { grantXp, settleMatch } from "../game/settlement.js";
import Profile from "../models/Profile.js";
import { concurrently } from "./helpers/concurrently.js";
import { NOW, lobby, marks } from "./helpers/settlementLobby.js";
import { createUser } from "./helpers/users.js";

afterEach(() => vi.restoreAllMocks());

// One finished 10-question match: each player of `players` has a score of 600, which pays 6
// coins, and the given answer history.
const match = ({
  id = 1,
  gameType = "solo-classic",
  settings = { numQuestions: 10 },
  players = { racer: marks(6, 4) },
  guest
} = {}) => ({
  ...lobby({
    gameType,
    settings,
    startedAt: new Date(id * 1000),
    roster: Object.keys(players),
    playerStates: Object.fromEntries(
      Object.entries(players).map(([name, answerHistory]) => [
        name,
        { score: 600, answerHistory }
      ])
    )
  }),
  lobbyId: `lobby-${id}`,
  guest
});

const account = (username = "racer", profile) =>
  createUser({ username, profile });

const stored = (username = "racer") => Profile.collection.findOne({ username });

describe("a settled match", () => {
  it("stores the progress and pays match and level coins once", async () => {
    await account();

    await settleMatch(match(), NOW);
    const again = await settleMatch(match(), NOW);

    // 20 + 5 x 6 + 50 = 100 XP: level 2, which pays 25 coins on top of the 6 of the score.
    expect(again).toEqual([]);
    const profile = await stored();
    expect(profile.progress).toEqual({
      level: 2,
      xp: 0,
      prestige: 0,
      day: "2026-01-01",
      questionsToday: 10,
      v: 1
    });
    expect(profile.coins.earned).toBe(31);
  });

  it("adds every one of 10 matches settled at once", async () => {
    await account();

    await concurrently(10, (i) => settleMatch(match({ id: i + 1 }), NOW));

    // 50 XP x (5 + 0.85 + 0.7225 + 0.614125 + 0.52200625 + 0.4437053125) + 50 = 457.616828125:
    // levels 2 to 4 cost 375 of it, at 25 coins each, on top of 10 x 6 coins.
    const profile = await stored();
    expect(profile.progress).toMatchObject({
      level: 4,
      questionsToday: 100,
      v: 10
    });
    expect(profile.progress.xp).toBeCloseTo(82.616828125, 9);
    expect(profile.coins.earned).toBe(135);
    expect(profile.settledKeys).toHaveLength(10);
  });

  it("grants once when two instances settle one match together", async () => {
    await account();

    const [first, second] = await concurrently(2, () =>
      settleMatch(match(), NOW)
    );

    expect([...first, ...second]).toHaveLength(1);
    const profile = await stored();
    expect(profile.progress).toMatchObject({ level: 2, questionsToday: 10 });
    expect(profile.coins.earned).toBe(31);
  });
});

describe("an account's progress at settlement", () => {
  const today = (questionsToday, rest) => ({
    level: 1,
    xp: 0,
    prestige: 0,
    day: "2026-01-01",
    questionsToday,
    v: 5,
    ...rest
  });
  const withProgress = (progress) => account("racer", { progress });

  it("adds 42.5 XP for the sixth match of a day with 6 correct", async () => {
    await withProgress(today(50));

    await settleMatch(match(), NOW);

    expect((await stored()).progress).toMatchObject({
      xp: 42.5,
      questionsToday: 60,
      v: 6
    });
  });

  it("starts from nothing and keeps the coins of a profile from before XP", async () => {
    await account();
    await Profile.collection.updateOne(
      { username: "racer" },
      {
        $set: { coins: { earned: 7, bought: 3 } },
        $unset: { progress: "", cosmetics: "" }
      }
    );

    await settleMatch(match(), NOW);

    const profile = await stored();
    expect(profile.coins).toEqual({ earned: 38, bought: 3 });
    expect(profile.progress).toMatchObject({ level: 2, v: 1 });
  });

  it("gives a level's unlock and coins once", async () => {
    // 170 of the 175 XP to level 5: 100 XP more reaches it with 95 left.
    await withProgress(today(0, { level: 4, xp: 170, day: null }));

    await settleMatch(match(), NOW);
    await settleMatch(match(), NOW);

    const profile = await stored();
    expect(profile.cosmetics.owned).toEqual(["level-5"]);
    expect(profile.coins.earned).toBe(31);
    expect(profile.progress).toMatchObject({ level: 5, xp: 95 });
  });

  it.each([
    ["an account that answered nothing", marks(0, 0, 10)],
    ["an account that answered 4 wrong", marks(0, 4, 6)]
  ])(
    "leaves the day's count of %s, then pays its first match in full",
    async (_, idle) => {
      await account();

      await settleMatch(match({ players: { racer: idle } }), NOW);
      const after = await stored();
      await settleMatch(match({ id: 2 }), NOW);

      expect(after.progress).toMatchObject({ level: 1, xp: 0, day: null });
      expect(after.progress.questionsToday).toBe(0);
      expect((await stored()).progress).toMatchObject({ level: 2, xp: 0 });
    }
  );

  it("pays an account at prestige 1 more XP and the same coins", async () => {
    await account("p0", { progress: today(0, { day: null }) });
    await account("p1", { progress: today(0, { day: null, prestige: 1 }) });

    await settleMatch(
      match({
        gameType: "versus-classic",
        players: { p0: marks(6, 4), p1: marks(6, 4) }
      }),
      NOW
    );

    // 100 XP gives level 2; 150 XP gives level 2 with 50 left.
    const [p0, p1] = [await stored("p0"), await stored("p1")];
    expect(p0.progress).toMatchObject({ level: 2, xp: 0 });
    expect(p1.progress).toMatchObject({ level: 2, xp: 50, prestige: 1 });
    expect(p1.coins.earned).toBe(p0.coins.earned);
  });

  it("pays two accounts in one versus lobby what two solo accounts earn", async () => {
    await account("first");
    await account("second");
    const versus = match({
      gameType: "versus-classic",
      players: { first: marks(10), second: marks(10) }
    });
    versus.gameState.playerStates.first.score = 900;

    await settleMatch(versus, NOW);

    // 20 + 5 x 10 + 50 = 120 XP each, won or lost: level 2 with 20 left.
    for (const name of ["first", "second"]) {
      expect((await stored(name)).progress).toMatchObject({
        level: 2,
        xp: 20,
        questionsToday: 10
      });
    }
  });

  it("pays nobody for a guest's match", async () => {
    await account();

    expect(await settleMatch(match({ guest: true }), NOW)).toEqual([]);

    expect((await stored()).progress?.level).toBeUndefined();
  });

  it("gives up after 10 lost writes and leaves the match to be paid later", async () => {
    await withProgress(today(0));
    const write = Profile.collection.findOneAndUpdate.bind(Profile.collection);
    const lost = vi
      .spyOn(Profile.collection, "findOneAndUpdate")
      .mockImplementation(async (...args) => {
        // another result of the account gets in between the read and the write
        await Profile.collection.updateOne(
          { username: "racer" },
          { $inc: { "progress.v": 1 } }
        );
        return write(...args);
      });

    await expect(settleMatch(match(), NOW)).rejects.toThrow();

    expect(lost).toHaveBeenCalledTimes(10);
    const profile = await stored();
    expect(profile.progress).toMatchObject({ level: 1, xp: 0, v: 15 });
    expect(profile.coins.earned).toBe(0);
    expect(profile.settledKeys).toEqual([]);
  });
});

describe("a write that throws while a player's share is recorded", () => {
  // Node and the database driver throw RangeError too, and such a failure may pass on a retry:
  // only stored figures the rules refuse may cost a player their XP.
  it("rejects the settlement on a RangeError that is not about the stored figures", async () => {
    await account();
    vi.spyOn(Profile.collection, "findOneAndUpdate").mockRejectedValueOnce(
      new RangeError("Invalid time value")
    );

    await expect(settleMatch(match(), NOW)).rejects.toThrow(
      "Invalid time value"
    );
    expect((await stored()).settledKeys).toEqual([]);
  });
});

describe("what settlement reports", () => {
  it("returns the balance, what the XP did and the badge", async () => {
    await account("racer", { cosmetics: { equipped: { frame: "level-5" } } });

    const credited = await settleMatch(match(), NOW);

    expect(credited).toEqual([
      {
        username: "racer",
        currency: 31,
        xp: {
          gained: 100,
          level: 2,
          xp: 0,
          xpToNext: 125,
          prestige: 0,
          levelUps: [2],
          levelCoins: 25
        },
        badge: { level: 2, prestige: 0, equipped: { frame: "level-5" } }
      }
    ]);
  });

  it.each([
    ["absent", undefined],
    ["without a question count", {}]
  ])(
    "pays no XP and says why when the settings are %s",
    async (_, settings) => {
      await account();
      const warned = vi.spyOn(console, "warn").mockImplementation(() => {});

      const [credited] = await settleMatch(
        { ...match(), gameSettings: settings },
        NOW
      );

      expect(credited).toEqual({
        username: "racer",
        currency: 6,
        badge: { level: 1, prestige: 0, equipped: {} }
      });
      expect(warned).toHaveBeenCalledWith(
        expect.stringMatching(/No XP .*lobby-1/)
      );
      expect((await stored()).progress?.level).toBeUndefined();
    }
  );
});

describe("grantXp", () => {
  const solved = { answered: 1, total: 1, correct: 1 };
  const grant = (counts = solved) =>
    grantXp("racer", "daily:2026-01-01", counts, NOW);

  it("grants a result that is no lobby match, once", async () => {
    await account();

    const [first, second] = await concurrently(2, () => grant());
    const later = await grant();

    // 20 / 10 + 5 + 50 = 57 XP, and no match counters.
    expect([first, second].filter(Boolean)).toEqual([
      {
        username: "racer",
        currency: 0,
        xp: {
          gained: 57,
          level: 1,
          xp: 57,
          xpToNext: 100,
          prestige: 0,
          levelUps: [],
          levelCoins: 0
        },
        badge: { level: 1, prestige: 0, equipped: {} }
      }
    ]);
    expect(later).toBeNull();
    const profile = await stored();
    expect(profile.settledKeys).toEqual(["daily:2026-01-01"]);
    expect(profile.progress.questionsToday).toBe(1);
    expect(profile.matchHistory).toEqual([]);
  });

  it.each([
    ["no counts", null],
    ["a total of 0", { answered: 0, total: 0, correct: 0 }],
    ["a missing total", { answered: 1, correct: 1 }]
  ])("writes nothing for %s", async (_, counts) => {
    await account();
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(await grant(counts)).toBeNull();

    expect((await stored()).settledKeys).toEqual([]);
  });
});
