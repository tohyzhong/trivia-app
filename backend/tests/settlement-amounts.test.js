import { describe, expect, it } from "vitest";
import {
  computeSettlements,
  settleMatch,
  settlementKey
} from "../game/settlement.js";
import Profile from "../models/Profile.js";
import { concurrently } from "./helpers/concurrently.js";
import { createUser } from "./helpers/users.js";

const NOW = new Date("2026-01-01T00:00:00Z");

const lobby = ({ gameType = "solo-classic", settings, ...state } = {}) => ({
  lobbyId: "lobby-1",
  gameType,
  gameSettings: { numQuestions: 3, difficulty: 2, ...settings },
  gameState: {
    startedAt: new Date(1000),
    roster: ["a"],
    questionCategories: ["General", "Slang", "General"],
    playerStates: {},
    ...state
  }
});

const settlementOf = (username, settlements) =>
  settlements.find((s) => s.username === username);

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
});

describe("computeSettlements ranking", () => {
  it("ranks ties together and counts the top half as wins", () => {
    const settlements = computeSettlements(
      lobby({
        gameType: "versus-knowledge",
        roster: ["a", "b", "c"],
        playerStates: {
          a: { score: 300 },
          b: { score: 300 },
          c: { score: 100 }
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

describe("computeSettlements ranking beyond the podium", () => {
  it("labels the fourth place 4th", () => {
    const settlements = computeSettlements(
      lobby({
        gameType: "versus-knowledge",
        roster: ["a", "b", "c", "d"],
        playerStates: {
          a: { score: 400 },
          b: { score: 300 },
          c: { score: 200 },
          d: { score: 100 }
        }
      }),
      NOW
    );

    expect(settlements.map((s) => s.entry.state)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th"
    ]);
  });
});

describe("computeSettlements match history", () => {
  const tally = (answerHistory, settings) => {
    const [a] = computeSettlements(
      lobby({
        gameType: "solo-knowledge",
        settings,
        questionCategories: [],
        playerStates: { a: { answerHistory } }
      }),
      NOW
    );
    return { ...a.entry.categoryStats };
  };

  it("tallies a knowledge match under Overall", () => {
    expect(tally({ 2: "correct" }, {})).toEqual({
      Overall: { correct: 1, total: 3 }
    });
  });

  it("tallies a community knowledge match under Community", () => {
    expect(tally({ 2: "correct" }, { community: true })).toEqual({
      Community: { correct: 1, total: 3 }
    });
  });

  it("keeps the team answer history of a co-op match, and an empty one without a team", () => {
    const [withTeam] = computeSettlements(
      lobby({
        gameType: "coop-classic",
        team: { teamScore: 100, teamAnswerHistory: { 1: "correct" } },
        playerStates: { a: {} }
      }),
      NOW
    );
    const [alone] = computeSettlements(lobby({ playerStates: { a: {} } }), NOW);

    expect(withTeam.entry.teamAnswerHistory).toEqual({ 1: "correct" });
    expect(alone.entry.teamAnswerHistory).toEqual({});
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

    expect(credited).toEqual([{ username: "racer", currency: 3 }]);
  });

  it("keeps every credit when two matches and 20 top-ups land at once", async () => {
    await createUser({ username: "racer", profile: { currency: 1000 } });

    await concurrently(22, (i) =>
      i < 2
        ? settleMatch(soloMatch(`lobby-${i}`, 1000 + i), NOW)
        : Profile.collection.updateOne(
            { username: "racer" },
            { $inc: { currency: 100 } }
          )
    );

    const profile = await Profile.collection.findOne({ username: "racer" });
    expect(profile.currency).toBe(1000 + 2 * 3 + 20 * 100);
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

    expect(credited).toEqual([{ username: "racer", currency: 3 }]);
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
