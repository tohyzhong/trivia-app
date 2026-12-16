import { describe, expect, it } from "vitest";
import {
  answersOf,
  coinsFor,
  formatOf,
  modeOf,
  scoreRound,
  scoreTeamRound,
  speedScore,
  teamResult,
  versusPlacing
} from "../game/rules.js";

describe("speedScore", () => {
  // Hand calculations with a 10 second limit: 100 * exp(-0.8 * (seconds - 3) / 7).
  it.each([
    [0, 100],
    [3000, 100],
    [4000, 89],
    [6000, 71],
    [10000, 45],
    [12000, 40],
    [15000, 40],
    [15500, 40]
  ])("scores an answer at %i ms of a 10 s round as %i", (elapsed, points) => {
    expect(speedScore(elapsed, 10000)).toBe(points);
  });

  it("scales the decay to the time limit", () => {
    // 100 * exp(-0.8 * (30 - 3) / 57) = 68.
    expect(speedScore(30000, 60000)).toBe(68);
  });

  it("doubles the points", () => {
    expect(speedScore(4000, 10000, true)).toBe(178);
    expect(speedScore(12000, 10000, true)).toBe(80);
  });

  it("gives full points to an answer stored before the round opened", () => {
    expect(speedScore(-5000, 10000)).toBe(100);
  });

  it("is never negative or not a number, and never rises as the answer gets later", () => {
    for (const limitMs of [3000, 5000, 10000, 30000, 60000]) {
      let previous = Infinity;
      for (let elapsed = 0; elapsed <= limitMs + 8000; elapsed += 125) {
        const points = speedScore(elapsed, limitMs);
        expect(Number.isFinite(points)).toBe(true);
        expect(points).toBeGreaterThanOrEqual(0);
        expect(points).toBeLessThanOrEqual(100);
        expect(points).toBeLessThanOrEqual(previous);
        previous = points;
      }
    }
    expect(speedScore(Number.NaN, 10000)).toBe(0);
  });
});

describe("gameType parts", () => {
  it.each([
    ["solo-classic", "solo", "classic"],
    ["coop-knowledge", "coop", "knowledge"],
    ["versus-classic", "versus", "classic"]
  ])("reads %s as mode %s and format %s", (gameType, mode, format) => {
    expect(modeOf(gameType)).toBe(mode);
    expect(formatOf(gameType)).toBe(format);
  });
});

const opened = new Date("2030-01-01T00:00:00Z");
const at = (seconds) => new Date(opened.getTime() + seconds * 1000);
const round = (number) => ({
  format: "classic",
  number,
  openedAt: opened,
  limitMs: 10000
});
const question = { correctOption: 3 };
const streak = (count) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, i) => [i + 1, "correct"])
  );

describe("scoreRound", () => {
  it("scores a correct answer by its time, adds the streak and keeps the earlier score", () => {
    const scored = scoreRound(
      { a: { score: 50, answerHistory: streak(3) } },
      { a: { option: 3, at: at(4) } },
      question,
      round(4)
    );
    // 89 for 4 s, and 10 for each of 3 correct rounds before.
    expect(scored.a).toEqual({
      score: 50 + 89 + 30,
      correctScore: 89,
      streakBonus: 30,
      answerHistory: { ...streak(3), 4: "correct" }
    });
  });

  it("counts at most 5 earlier rounds toward the streak, and a wrong round ends it", () => {
    const players = {
      a: { answerHistory: streak(7) },
      b: { answerHistory: { ...streak(7), 6: "wrong" } }
    };
    const answers = {
      a: { option: 3, at: at(0) },
      b: { option: 3, at: at(0) }
    };
    const scored = scoreRound(players, answers, question, round(8));
    expect(scored.a.streakBonus).toBe(50);
    // Round 7 is correct, 6 is wrong: one round in a row.
    expect(scored.b.streakBonus).toBe(10);
  });

  it("doubles the points of a player with Double Points, not the streak bonus", () => {
    const scored = scoreRound(
      { a: { powerups: { "Double Points": true }, answerHistory: streak(1) } },
      { a: { option: 3, at: at(4) } },
      question,
      round(2)
    );
    expect(scored.a).toMatchObject({ correctScore: 178, streakBonus: 10 });
  });

  it("marks a wrong answer, and a missing one without power-ups, and fills earlier gaps", () => {
    const scored = scoreRound(
      { a: { score: 20 }, b: { score: 20, answerHistory: { 1: "correct" } } },
      { a: { option: 1, at: at(1) } },
      question,
      round(3)
    );
    expect(scored.a).toEqual({
      score: 20,
      correctScore: 0,
      streakBonus: 0,
      answerHistory: { 1: "missing", 2: "missing", 3: "wrong" }
    });
    expect(scored.b).toEqual({
      score: 20,
      correctScore: 0,
      streakBonus: 0,
      answerHistory: { 1: "correct", 2: "missing", 3: "missing" }
    });
  });

  it("marks every earlier round without an entry missing, also behind an entry that exists", () => {
    const scored = scoreRound(
      { a: { answerHistory: { 2: "correct" } } },
      { a: { option: 1, at: at(1) } },
      question,
      round(4)
    );
    expect(scored.a.answerHistory).toEqual({
      1: "missing",
      2: "correct",
      3: "missing",
      4: "wrong"
    });
  });
});

describe("scoreRound edge cases", () => {
  it("earns no streak bonus for a correct answer with no stored time", () => {
    const scored = scoreRound(
      { a: { answerHistory: streak(2) } },
      { a: { option: 3 } },
      question,
      round(3)
    );
    expect(scored.a).toMatchObject({
      correctScore: 0,
      streakBonus: 0,
      score: 0
    });
    expect(scored.a.answerHistory[3]).toBe("correct");
  });

  it("scores a knowledge answer on its words", () => {
    const scored = scoreRound(
      { a: {} },
      { a: { option: "  PARIS! ", at: at(0) } },
      { correctOption: "Paris" },
      { ...round(1), format: "knowledge" }
    );
    expect(scored.a).toMatchObject({ correctScore: 100, score: 100 });
  });
});

describe("teamResult", () => {
  const vote = (username, option) => ({ username, option });

  it("is right when the most voted option is the right one", () => {
    const result = teamResult([vote("a", 2), vote("b", 2), vote("c", 4)], 2);
    expect(result).toEqual({
      correct: true,
      maxVotes: 2,
      votes: { 2: ["a", "b"], 4: ["c"] }
    });
  });

  it("is wrong when the most voted option is not the right one", () => {
    expect(
      teamResult([vote("a", 2), vote("b", 4), vote("c", 4)], 2).correct
    ).toBe(false);
  });

  it("is right in a tie that includes the right option, whatever the size of the tie", () => {
    expect(teamResult([vote("a", 1), vote("b", 2)], 2).correct).toBe(true);
    expect(
      teamResult([vote("a", 1), vote("b", 2), vote("c", 3)], 3).correct
    ).toBe(true);
    expect(
      teamResult([vote("a", 1), vote("b", 1), vote("c", 2), vote("d", 2)], 2)
        .correct
    ).toBe(true);
  });

  it("is wrong in a tie that does not include the right option", () => {
    expect(
      teamResult([vote("a", 1), vote("b", 2), vote("c", 4)], 3).correct
    ).toBe(false);
  });

  it("never counts a player who did not answer as a vote", () => {
    const result = teamResult(
      [
        vote("a", 0),
        vote("b", ""),
        vote("c", undefined),
        vote("d", "  "),
        vote("e", 1)
      ],
      1
    );
    expect(result).toEqual({ correct: true, maxVotes: 1, votes: { 1: ["e"] } });
    expect(teamResult([vote("a", 0), vote("b", "")], 1)).toEqual({
      correct: false,
      maxVotes: 0,
      votes: {}
    });
  });

  it("matches typed answers on their words and numeric answers as text", () => {
    expect(
      teamResult(
        [vote("a", "Paris"), vote("b", "paris!"), vote("c", "Lyon")],
        "Paris"
      )
    ).toEqual({
      correct: true,
      maxVotes: 2,
      votes: { Paris: ["a", "b"], Lyon: ["c"] }
    });
    expect(
      teamResult([vote("a", "1984"), vote("b", "1984")], "1984").correct
    ).toBe(true);
  });
});

describe("scoreTeamRound", () => {
  const opened = new Date("2030-01-01T00:00:00Z");
  const round = (number, seconds) => ({
    format: "classic",
    number,
    openedAt: opened,
    limitMs: 10000,
    now: new Date(opened.getTime() + seconds * 1000)
  });
  const won = ["correct", {}];
  const question = { correctOption: 2 };

  it("scores the team once by the round time, with a streak from the team's own history", () => {
    const { team, players } = scoreTeamRound(
      { a: {}, b: {}, c: {} },
      { a: { option: 2 }, b: { option: 2 }, c: { option: 1 } },
      question,
      round(3, 4),
      { teamScore: 200, teamAnswerHistory: { 1: won, 2: won } }
    );
    // 89 for 4 s, and 10 for each of the 2 correct rounds before.
    expect(team).toMatchObject({
      teamCorrectScore: 89,
      teamStreakBonus: 20,
      teamScore: 309
    });
    expect(team.teamAnswerHistory[3]).toEqual([
      "correct",
      { 2: ["a", "b"], 1: ["c"] }
    ]);
    expect(players.a.answerHistory).toEqual({
      1: "missing",
      2: "missing",
      3: "correct"
    });
    expect(players.c.answerHistory[3]).toBe("wrong");
    expect(players.a).toMatchObject({ correctScore: 0, streakBonus: 0 });
  });

  it("doubles the team's points when any teammate has Double Points", () => {
    const { team } = scoreTeamRound(
      { a: {}, b: { powerups: { "Double Points": true } } },
      { a: { option: 2 }, b: { option: 2 } },
      question,
      round(1, 4),
      {}
    );
    expect(team).toMatchObject({ teamCorrectScore: 178, teamScore: 178 });
  });

  it("keeps the team's score for a wrong round and marks a round nobody answered", () => {
    const wrong = scoreTeamRound(
      { a: {}, b: {} },
      { a: { option: 1 }, b: { option: 1 } },
      question,
      round(2, 1),
      { teamScore: 50, teamAnswerHistory: { 1: won } }
    );
    expect(wrong.team).toMatchObject({ teamScore: 50, teamCorrectScore: 0 });
    expect(wrong.team.teamAnswerHistory[2]).toEqual([
      "wrong",
      { 1: ["a", "b"] }
    ]);

    const silent = scoreTeamRound(
      { a: {}, b: {} },
      {},
      question,
      round(1, 10),
      {}
    );
    expect(silent.team.teamAnswerHistory[1]).toEqual(["missing"]);
    expect(silent.players.a.answerHistory).toEqual({ 1: "missing" });
    expect(silent.team.teamScore).toBe(0);
  });
});

describe("versusPlacing", () => {
  it("ranks ties together and counts the top half as wins", () => {
    expect(versusPlacing({ a: 300, b: 300, c: 100 })).toEqual({
      a: { rank: 1, won: true },
      b: { rank: 1, won: true },
      c: { rank: 3, won: false }
    });
    expect(versusPlacing({ a: 300, b: 200, c: 100, d: 50 })).toEqual({
      a: { rank: 1, won: true },
      b: { rank: 2, won: true },
      c: { rank: 3, won: false },
      d: { rank: 4, won: false }
    });
  });

  it("credits no win to a player who scored nothing, so a tie at zero has no winner", () => {
    expect(versusPlacing({ a: 0, b: 0 })).toEqual({
      a: { rank: 1, won: false },
      b: { rank: 1, won: false }
    });
    expect(versusPlacing({ a: 100, b: 0, c: 0, d: 0 })).toMatchObject({
      a: { rank: 1, won: true },
      b: { rank: 2, won: false }
    });
  });
});

describe("coinsFor", () => {
  it("pays one coin for every 100 points, rounded down", () => {
    expect(coinsFor(0)).toBe(0);
    expect(coinsFor(99)).toBe(0);
    expect(coinsFor(250)).toBe(2);
  });
});

describe("answersOf", () => {
  it("lists the answers of the roster in roster order, and leaves out missing and blank ones and players who are not on it", () => {
    const answers = {
      cy: { option: "doge" },
      ann: { option: 3 },
      bob: { option: "  " },
      di: {},
      eve: { option: 0 },
      gone: { option: 1 }
    };

    expect(
      answersOf(["ann", "bob", "cy", "di", "eve", "fay"], answers)
    ).toEqual([3, "doge"]);
  });

  it("does not read a name that only the object prototype has", () => {
    expect(answersOf(["constructor", "toString"], {})).toEqual([]);
  });
});
