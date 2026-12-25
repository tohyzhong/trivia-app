import { describe, expect, it } from "vitest";
import {
  computeSettlements,
  settleMatch,
  settlementKey
} from "../game/settlement.js";
import Profile from "../models/Profile.js";
import { concurrently } from "./helpers/concurrently.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";
import { NOW, lobby, settlementOf } from "./helpers/settlementLobby.js";
describe("settlementKey", () => {
  it("names a match by its lobby and start time", () => {
    expect(settlementKey("abc", new Date(1000))).toBe("abc:1000");
  });
});
describe("computeSettlements", () => {
  it("splits a co-op team score across the roster and counts each answer", () => {
    const settlements = computeSettlements(
      lobby({
        gameType: "coop-classic",
        roster: ["a", "b"],
        team: { teamScore: 399 },
        playerStates: {
          a: { answerHistory: { 1: "correct", 2: "wrong", 3: "correct" } },
          b: { answerHistory: { 1: "correct" } }
        }
      }),
      NOW
    );

    const a = settlementOf("a", settlements);
    // 399 / 2 players = 199.5 coins' worth of score: 1 whole hundred, 200 points when rounded.
    expect(a.currency).toBe(1);
    expect(a.inc).toMatchObject({
      "leaderboardStats.classic.coop.General.total": 2,
      "leaderboardStats.classic.coop.General.correct": 2,
      "leaderboardStats.classic.coop.Slang.total": 1,
      "leaderboardStats.classic.coop.Slang.correct": 0,
      "leaderboardStats.classic.coop.overall.total": 3,
      "leaderboardStats.classic.coop.overall.correct": 2,
      "leaderboardStats.classic.coop.overall.score": 200,
      "leaderboardStats.classic.overall.overall.score": 200,
      "leaderboardStats.classic.coop.overall.totalMatches": 0
    });
    expect(a.entry).toMatchObject({ state: "coop", color: "solo" });
    const b = settlementOf("b", settlements);
    expect(b.inc["leaderboardStats.classic.coop.overall.correct"]).toBe(1);
  });

  it("shares a co-op team score among the players still in the game", () => {
    const settlements = computeSettlements(
      lobby({
        gameType: "coop-classic",
        roster: ["a", "b", "gone"],
        team: { teamScore: 400 },
        playerStates: { a: {}, b: {} }
      }),
      NOW
    );

    // 400 shared by the 2 players who stayed: 200 points and 2 coins each, nothing for the leaver.
    const [a, , gone] = settlements;
    expect(a.currency).toBe(2);
    expect(a.inc["leaderboardStats.classic.coop.overall.score"]).toBe(200);
    expect(gone.currency).toBe(0);
    expect(gone.inc["leaderboardStats.classic.coop.overall.score"]).toBe(0);
    expect(gone.inc["leaderboardStats.classic.coop.overall.total"]).toBe(3);
  });
  it("gives no team share to a co-op player who left during the match and is kept as absent", () => {
    const settlements = computeSettlements(
      lobby({
        gameType: "coop-classic",
        roster: ["a", "b", "gone"],
        team: { teamScore: 400 },
        // Leaving a running match keeps the player's state, marked absent.
        playerStates: { a: {}, b: {}, gone: { absent: true } }
      }),
      NOW
    );

    const [a, , gone] = settlements;
    expect(a.currency).toBe(2);
    // The result shows each player the share they were paid, not the team total.
    expect([a.result.score, a.result.coins]).toEqual([200, 2]);
    expect([gone.result.score, gone.result.coins]).toEqual([0, 0]);
    expect(gone.result.rounds).toEqual(["none", "none", "none"]);
    expect(gone.currency).toBe(0);
    expect(gone.inc["leaderboardStats.classic.coop.overall.score"]).toBe(0);
  });
});
// Two of the three rounds answered: enough for a win against this player to count.
const PLAYED = { 1: "wrong", 2: "wrong" };
describe("computeSettlements ranking", () => {
  it("ranks ties together and counts the top half as wins", () => {
    const settlements = computeSettlements(
      lobby({
        gameType: "versus-knowledge",
        roster: ["a", "b", "c"],
        playerStates: {
          a: { score: 300, answerHistory: PLAYED },
          b: { score: 300, answerHistory: PLAYED },
          c: { score: 100, answerHistory: PLAYED }
        }
      }),
      NOW
    );

    expect(settlements.map((s) => s.entry.state)).toEqual([
      "1st",
      "1st",
      "3rd"
    ]);
    const wins = settlements.map(
      (s) => s.inc["leaderboardStats.knowledge.versus.overall.wonMatches"]
    );
    expect(wins).toEqual([1, 1, 0]);
    expect(settlementOf("c", settlements)).toMatchObject({
      currency: 1,
      entry: { color: "lose" }
    });
  });
});
describe("computeSettlements ties at zero", () => {
  it("credits no win to players who all scored nothing, and none to a zero behind a winner", () => {
    const wonMatches = (settlements) =>
      settlements.map(
        (s) => s.inc["leaderboardStats.knowledge.versus.overall.wonMatches"]
      );
    const settle = (scores) =>
      computeSettlements(
        lobby({
          gameType: "versus-knowledge",
          roster: Object.keys(scores),
          playerStates: Object.fromEntries(
            Object.entries(scores).map(([name, score]) => [
              name,
              { score, answerHistory: PLAYED }
            ])
          )
        }),
        NOW
      );

    expect(wonMatches(settle({ a: 0, b: 0 }))).toEqual([0, 0]);
    // Ranks 1, 2, 2, 2: only the player with points wins, though rank 2 is in the top half.
    expect(wonMatches(settle({ a: 100, b: 0, c: 0, d: 0 }))).toEqual([
      1, 0, 0, 0
    ]);
  });
});
describe("computeSettlements buckets", () => {
  // The bucket names a match writes counters under, read from the counter paths.
  const bucketsOf = (inc) => [
    ...new Set(
      Object.keys(inc)
        .filter((path) => path.startsWith("leaderboardStats.classic.solo."))
        .map((path) => path.split(".")[3])
    )
  ];

  it("settles questions of the Community category under Community alone and the rest under their own bucket and overall", () => {
    const [a] = computeSettlements(
      lobby({
        questionCategories: ["Community", "General", "Community"],
        playerStates: {
          a: {
            score: 100,
            answerHistory: { 1: "correct", 2: "correct", 3: "wrong" }
          }
        }
      }),
      NOW
    );

    // 2 Community questions (1 right), 1 General question (right); the General one also feeds overall.
    expect(a.inc).toMatchObject({
      "leaderboardStats.classic.solo.Community.total": 2,
      "leaderboardStats.classic.solo.Community.correct": 1,
      "leaderboardStats.classic.solo.General.total": 1,
      "leaderboardStats.classic.solo.General.correct": 1,
      "leaderboardStats.classic.solo.overall.total": 1,
      "leaderboardStats.classic.solo.overall.correct": 1,
      "leaderboardStats.classic.solo.Community.score": 100
    });
    // A match with a Community question is scored under Community, not overall.
    expect(
      Object.hasOwn(a.inc, "leaderboardStats.classic.solo.overall.score")
    ).toBe(false);
  });

  it.each([
    ["fewer categories stored than questions", ["General", ""], ["General"]],
    ["no categories stored", undefined, []]
  ])(
    "counts every question under overall when %s",
    (_label, questionCategories, named) => {
      const [a] = computeSettlements(
        lobby({
          questionCategories,
          playerStates: { a: { answerHistory: { 1: "correct" } } }
        }),
        NOW
      );

      expect(bucketsOf(a.inc).sort()).toEqual([...named, "overall"].sort());
      expect(a.inc["leaderboardStats.classic.solo.overall.total"]).toBe(3);
    }
  );

  it("settles a community knowledge match under the Community bucket only", () => {
    const [a] = computeSettlements(
      lobby({
        gameType: "solo-knowledge",
        settings: { community: true },
        questionCategories: [],
        playerStates: { a: { score: 150, answerHistory: { 2: "correct" } } }
      }),
      NOW
    );

    expect(a.inc).toMatchObject({
      "leaderboardStats.knowledge.solo.Community.total": 3,
      "leaderboardStats.knowledge.solo.Community.correct": 1,
      "leaderboardStats.knowledge.solo.Community.score": 150
    });
    expect(
      Object.hasOwn(a.inc, "leaderboardStats.knowledge.solo.overall.total")
    ).toBe(false);
  });

  it("leaves a category that would split a counter path out of its own bucket", () => {
    const [a] = computeSettlements(
      lobby({ questionCategories: ["Pop.Culture", "$set", "General"] }),
      NOW
    );

    const paths = Object.keys(a.inc);
    expect(paths.some((p) => p.includes("Pop") || p.includes("$set"))).toBe(
      false
    );
    expect(a.inc["leaderboardStats.classic.solo.overall.total"]).toBe(3);
  });

  it("pays the stored roster, and a roster player with no state scores nothing", () => {
    const settlements = computeSettlements(
      lobby({
        roster: ["a", "gone"],
        playerStates: { a: { score: 250 } }
      }),
      NOW
    );

    expect(settlements.map((s) => s.username)).toEqual(["a", "gone"]);
    expect(settlementOf("gone", settlements).currency).toBe(0);
  });
});
describe("settleMatch", () => {
  const soloMatch = (lobbyId, startedAt, category = "General") => ({
    ...lobby({
      roster: ["racer"],
      startedAt: new Date(startedAt),
      settings: { numQuestions: 1 },
      questionCategories: [category],
      playerStates: { racer: { score: 300, answerHistory: { 1: "correct" } } }
    }),
    lobbyId
  });

  it("pays a match whose category holds a NUL byte", async () => {
    await createUser({ username: "racer" });

    const credited = await settleMatch(
      soloMatch("lobby-1", 1000, "a\u0000b"),
      NOW
    );

    expect(credited).toMatchObject([{ username: "racer", currency: 3 }]);
  });

  it("keeps every credit and debit when two matches, 5 purchases and 20 top-ups land at once", async () => {
    const { cookie } = await createUser({
      username: "racer",
      profile: { coins: { bought: 1000 } }
    });
    const send = [
      (i) => settleMatch(soloMatch(`lobby-${i}`, 1000 + i), NOW),
      () =>
        request
          .post("/api/shop/buy-powerup")
          .set("Cookie", cookie)
          .send({ powerupName: "Hint Boost" }),
      () =>
        Profile.collection.updateOne(
          { username: "racer" },
          { $inc: { "coins.bought": 100 } }
        )
    ];

    await concurrently(27, (i) => send[i < 2 ? 0 : i < 7 ? 1 : 2](i));

    const profile = await Profile.collection.findOne({ username: "racer" });
    // Whether a purchase takes a match's coins or bought ones depends on which lands first, so
    // only the total is fixed: 1000 held, 2 matches of 3, 20 top-ups of 100, 5 power-ups of 40.
    expect(profile.coins.earned + profile.coins.bought).toBe(
      1000 + 2 * 3 + 20 * 100 - 5 * 40
    );
    expect(profile.powerups.hintBoosts).toBe(5);
    expect(profile.matchHistory).toHaveLength(2);
    expect(profile.leaderboardStats.classic.solo.overall).toMatchObject({
      total: 2,
      correct: 2,
      score: 600
    });
  });

  it.each([
    ["no stats field", { $unset: { leaderboardStats: "" } }],
    ["stats stored as null", { $set: { leaderboardStats: null } }]
  ])("gives a profile with %s its first counters", async (_label, update) => {
    await createUser({ username: "racer" });
    await Profile.collection.updateOne({ username: "racer" }, update);

    const credited = await settleMatch(soloMatch("lobby-1", 1000), NOW);

    expect(credited).toMatchObject([{ username: "racer", currency: 3 }]);
    const profile = await Profile.collection.findOne({ username: "racer" });
    expect(profile.leaderboardStats.classic.solo.overall.total).toBe(1);
  });

  it("keeps the newest 10 history entries and 50 settled keys", async () => {
    await createUser({ username: "racer" });

    for (let i = 0; i < 52; i++) {
      await settleMatch(soloMatch("lobby-1", 1000 + i), NOW);
    }

    const profile = await Profile.collection.findOne({ username: "racer" });
    expect(profile.matchHistory).toHaveLength(10);
    expect(profile.settledKeys).toHaveLength(50);
    expect(profile.settledKeys.at(-1)).toBe("lobby-1:1051");
  });
});
describe("computeSettlements in Quick Draw", () => {
  const quick = (playerStates) =>
    computeSettlements(
      lobby({
        gameType: "versus-classic",
        settings: { numQuestions: 10, ruleset: "quickdraw" },
        roster: Object.keys(playerStates),
        playerStates
      }),
      NOW
    );

  // Coin points of an instant perfect match, of one answered at 3 s and of 7 in 10 at 10 s.
  it.each([
    [8000, 13],
    [7650, 12],
    [3885, 6]
  ])("pays %i coin points %i coins", (coinScore, coins) => {
    const [a] = quick({ a: { score: coinScore + 2000, coinScore } });

    expect(a.currency).toBe(coins);
    expect(a.result.coins).toBe(coins);
    expect(a.result.score).toBe(coinScore + 2000);
  });

  it("pays two accounts of one player what two solo players get", () => {
    const pair = quick({
      a: { score: 10000, coinScore: 8000 },
      b: { score: 8000, coinScore: 8000 }
    });

    expect(pair.map((p) => p.currency)).toEqual([13, 13]);
  });

  it("adds no leaderboard score, but the win", () => {
    // Half of the ten rounds answered: enough for a win against this player to count.
    const answered = Object.fromEntries(
      [1, 2, 3, 4, 5].map((round) => [round, "wrong"])
    );
    const [a] = quick({
      a: { score: 900, coinScore: 800 },
      b: { score: 0, coinScore: 0, answerHistory: answered }
    });

    expect(a.inc).not.toHaveProperty([
      "leaderboardStats.classic.versus.overall.score"
    ]);
    expect(a.inc["leaderboardStats.classic.versus.overall.wonMatches"]).toBe(1);
  });
});
