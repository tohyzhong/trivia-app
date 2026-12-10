import { describe, expect, it } from "vitest";
import { scoreRound, scoreTeamRound } from "../game/rules.js";

const openedAt = new Date("2030-01-01T00:00:00Z");
const at = (ms) => new Date(openedAt.getTime() + ms);

describe("a co-op streak bonus", () => {
  const round = {
    format: "classic",
    number: 3,
    openedAt,
    limitMs: 10000,
    now: at(1000)
  };
  const score = (teamAnswerHistory) =>
    scoreTeamRound(
      { a: {} },
      { a: { option: 1, at: at(1000) } },
      { correctOption: 1 },
      round,
      { teamScore: 0, teamAnswerHistory }
    ).team;

  // A correct answer inside 3 s is worth 100; each earlier correct round in a row adds 10.
  it.each([
    ["a wrong round just before", { 1: ["correct", {}], 2: ["wrong", {}] }, 0],
    [
      "a round nobody answered just before",
      { 1: ["correct", {}], 2: ["missing"] },
      0
    ],
    [
      "a wrong round two rounds back",
      { 1: ["wrong", {}], 2: ["correct", {}] },
      10
    ],
    [
      "two correct rounds just before",
      { 1: ["correct", {}], 2: ["correct", {}] },
      20
    ]
  ])(
    "counts only the unbroken run of correct rounds after %s",
    (_, history, bonus) => {
      const team = score(history);

      expect(team.teamStreakBonus).toBe(bonus);
      expect(team.teamScore).toBe(100 + bonus);
    }
  );
});

describe("an answer after the time limit", () => {
  // 10 s limit: an answer at 12 s is worth max(40, round(100 * exp(-0.8 * 9 / 7))) = 40, and one
  // at the limit is worth round(100 * exp(-0.8)) = 45.
  it("scores below the limit's points, unless the player has extra time, which caps it at the limit", () => {
    const players = { ann: {}, bob: { extraMs: 5000 } };
    const answers = {
      ann: { option: 1, at: at(12000) },
      bob: { option: 1, at: at(12000) }
    };

    const scored = scoreRound(
      players,
      answers,
      { correctOption: 1 },
      { format: "classic", number: 1, openedAt, limitMs: 10000 }
    );

    expect(scored.ann.correctScore).toBe(40);
    expect(scored.bob.correctScore).toBe(45);
  });
});
