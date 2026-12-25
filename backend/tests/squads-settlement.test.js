import { describe, expect, it } from "vitest";
import Profile from "../models/Profile.js";
import { computeSettlements, settleMatch } from "../game/settlement.js";
import { coinsFor } from "../game/rules.js";
import { lobby, NOW, settlementOf } from "./helpers/settlementLobby.js";
import { createUser } from "./helpers/users.js";

const RIGHT = { 1: "correct", 2: "correct", 3: "correct" };
const WRONG = { 1: "wrong", 2: "wrong", 3: "wrong" };

let matches = 0;
// A finished three-question versus match. Every player answered each question unless `marks` says
// otherwise; with no `squads` it is an ordinary versus match of the same scores.
const match = (squads, scores, { marks = {}, states = {}, ruleset } = {}) => ({
  ...lobby({
    gameType: "versus-classic",
    settings: { teams: Boolean(squads), ruleset },
    roster: Object.keys(scores),
    startedAt: new Date(++matches),
    ...(squads && { squads }),
    playerStates: Object.fromEntries(
      Object.entries(scores).map(([name, score]) => [
        name,
        {
          score,
          answerHistory: marks[name] ?? (score > 0 ? RIGHT : WRONG),
          ...states[name]
        }
      ])
    )
  }),
  lobbyId: "teams"
});

const THREE_AGAINST_TWO = { A: ["a", "b", "c"], B: ["d", "e"] };
const TWO_AGAINST_TWO = { A: ["a", "b"], B: ["c", "d"] };
const SCORES = { a: 600, b: 300, c: 0, d: 400, e: 400 };

const settle = (squads, scores, options) =>
  computeSettlements(match(squads, scores, options), NOW);

describe("what a teams match tells each player", () => {
  it("gives each the team, its average and whether it won, in the result and the history", () => {
    const settlements = settle(THREE_AGAINST_TWO, SCORES);

    const loser = { team: "A", teamAverage: 300, teamWon: false };
    const winner = { team: "B", teamAverage: 400, teamWon: true };
    const a = settlementOf("a", settlements);
    const d = settlementOf("d", settlements);
    expect(a.result).toMatchObject(loser);
    expect(a.entry).toMatchObject({ ...loser, state: "loss", color: "lose" });
    expect(d.result).toMatchObject(winner);
    expect(d.entry).toMatchObject({ ...winner, state: "win", color: "win" });
  });

  it("keeps a member who left in the average", () => {
    const settlements = settle(THREE_AGAINST_TWO, SCORES, {
      states: { c: { absent: true } }
    });

    expect(settlementOf("a", settlements).result).toMatchObject({
      teamAverage: 300,
      teamWon: false
    });
  });

  it("calls equal averages a draw and credits no win to anyone", () => {
    const settlements = settle(TWO_AGAINST_TWO, {
      a: 500,
      b: 100,
      c: 300,
      d: 300
    });

    for (const { entry, inc, rivals, result } of settlements) {
      expect(result.teamWon).toBe(false);
      expect(entry).toMatchObject({ state: "draw", color: "lose" });
      expect(rivals).toEqual([]);
      expect(inc["leaderboardStats.classic.versus.overall.wonMatches"]).toBe(0);
    }
  });

  it.each([["points"], ["quickdraw"]])(
    "pays each member their own coins in %s, the same as with no teams",
    (ruleset) => {
      const scores = { a: 900, b: 100, c: 700, d: 700 };
      const states = Object.fromEntries(
        Object.entries(scores).map(([name, score]) => [
          name,
          { coinScore: score * 6 }
        ])
      );
      const coins = (squads) =>
        settle(squads, scores, { ruleset, states }).map((s) => s.currency);

      expect(coins(TWO_AGAINST_TWO)).toEqual([9, 1, 7, 7]);
      expect(coins(null)).toEqual([9, 1, 7, 7]);
      expect(Math.max(...coins(TWO_AGAINST_TWO))).toBe(coinsFor(900));
    }
  );
});

describe("a Quick Draw team's average", () => {
  it("is of the shown score, not of the points that pay coins", () => {
    const states = { a: { coinScore: 9000 }, b: { coinScore: 9000 } };
    const settlements = settle(
      TWO_AGAINST_TWO,
      { a: 900, b: 100, c: 600, d: 600 },
      { ruleset: "quickdraw", states }
    );

    expect(settlementOf("a", settlements).result).toMatchObject({
      teamAverage: 500,
      teamWon: false
    });
    expect(settlementOf("c", settlements).result).toMatchObject({
      teamAverage: 600,
      teamWon: true
    });
  });
});

describe("whom a team win is counted against", () => {
  const rivalsOf = (name, settlements) =>
    settlementOf(name, settlements).rivals;

  it("is the other team's players, for each winner who played", () => {
    const settlements = settle(THREE_AGAINST_TWO, SCORES);

    expect(rivalsOf("d", settlements)).toEqual(["a", "b", "c"]);
    expect(rivalsOf("e", settlements)).toEqual(["a", "b", "c"]);
    expect(rivalsOf("a", settlements)).toEqual([]);
  });

  it.each([
    ["never answered", { score: 0, marks: {} }],
    ["answered every question wrong", { score: 0, marks: WRONG }],
    [
      "scored in one of three and left",
      { score: 300, marks: { 1: "correct" }, absent: true }
    ]
  ])(
    "is nobody for a winning member who %s",
    (_case, { score, marks, absent }) => {
      const settlements = settle(
        TWO_AGAINST_TWO,
        { a: 900, b: score, c: 100, d: 100 },
        { marks: { b: marks }, states: { b: { absent } } }
      );
      const carried = settlementOf("b", settlements);

      expect(carried.rivals).toEqual([]);
      expect(
        carried.inc["leaderboardStats.classic.versus.overall.wonMatches"]
      ).toBe(0);
      expect(carried.currency).toBe(score / 100);
      expect(rivalsOf("a", settlements)).toEqual(["c", "d"]);
    }
  );

  it("counts a winning member who answered half the questions", () => {
    const settlements = settle(
      TWO_AGAINST_TWO,
      { a: 900, b: 100, c: 100, d: 100 },
      { marks: { b: { 1: "correct", 2: "wrong" } } }
    );

    expect(rivalsOf("b", settlements)).toEqual(["c", "d"]);
  });

  it("is nobody when no player of the other team played", () => {
    const settlements = settle(
      TWO_AGAINST_TWO,
      { a: 900, b: 900, c: 0, d: 0 },
      { marks: { c: {}, d: {} } }
    );

    expect(rivalsOf("a", settlements)).toEqual([]);
  });
});

// One person with four accounts, two on each team, the first team winning every time.
describe("four accounts playing teams against each other", () => {
  it("counts 3 wins a day for each winning account, 6 in all", async () => {
    for (const username of ["a", "b", "c", "d"]) {
      await createUser({ username });
    }
    const wins = async () =>
      (await Profile.collection.find().toArray())
        .filter(({ username }) => "abcd".includes(username))
        .reduce(
          (sum, p) =>
            sum + (p.leaderboardStats?.classic.versus.overall.wonMatches ?? 0),
          0
        );
    const totals = [];
    for (let i = 0; i < 4; i++) {
      await settleMatch(
        match(TWO_AGAINST_TWO, { a: 600, b: 600, c: 100, d: 100 }),
        NOW
      );
      totals.push(await wins());
    }

    expect(totals).toEqual([2, 4, 6, 6]);
  });

  // The cap is per opponent, so a new partner brings an opponent with no wins counted yet.
  it("counts 6 a day for an account that changes partner after 3 wins", async () => {
    for (const username of ["a", "b", "c", "d"]) {
      await createUser({ username });
    }
    const winsOfA = async () =>
      (await Profile.collection.findOne({ username: "a" })).leaderboardStats
        .classic.versus.overall.wonMatches;
    const sides = [
      ...Array(3).fill(TWO_AGAINST_TWO),
      ...Array(4).fill({ A: ["a", "c"], B: ["b", "d"] })
    ];
    const totals = [];
    for (const squads of sides) {
      const winning = (name) => (squads.A.includes(name) ? 600 : 100);
      const scores = Object.fromEntries(
        ["a", "b", "c", "d"].map((name) => [name, winning(name)])
      );
      await settleMatch(match(squads, scores), NOW);
      totals.push(await winsOfA());
    }

    expect(totals).toEqual([1, 2, 3, 4, 5, 6, 6]);
  });
});
