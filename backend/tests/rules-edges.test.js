import { describe, expect, it } from "vitest";
import {
  answersMatch,
  isAnswer,
  isCorrect,
  scoreTeamRound
} from "../game/rules.js";
import { roundScores } from "../game/roundScores.js";

describe("what counts as an answer", () => {
  it.each([[1], [4], ["x"], [" x "]])("accepts %j", (option) => {
    expect(isAnswer(option)).toBe(true);
  });

  it.each([
    [0],
    [-1],
    [1.5],
    [NaN],
    [""],
    ["   "],
    [null],
    [undefined],
    [{}],
    [true]
  ])("rejects %j", (option) => {
    expect(isAnswer(option)).toBe(false);
  });
});

describe("answersMatch", () => {
  it("never matches a typed answer of only spaces, even to an empty or blank canonical one", () => {
    expect(answersMatch("   ", "")).toBe(false);
    expect(answersMatch("   ", "  ")).toBe(false);
    expect(answersMatch("", "")).toBe(false);
  });
});

describe("isCorrect", () => {
  it("is false for a classic answer when the round has no question", () => {
    expect(isCorrect("classic", 2, null)).toBe(false);
    expect(isCorrect("classic", 2, undefined)).toBe(false);
  });
});

describe("a co-op round after earlier rounds", () => {
  const round = {
    format: "classic",
    number: 3,
    openedAt: new Date("2030-01-01T00:00:00Z"),
    limitMs: 10000,
    now: new Date("2030-01-01T00:00:01Z")
  };
  const answers = (option) => ({
    a: { option, at: new Date("2030-01-01T00:00:01Z") }
  });

  it("keeps each player's earlier marks and adds this round's", () => {
    const { players } = scoreTeamRound(
      { a: { answerHistory: { 1: "correct", 2: "wrong" } } },
      answers(1),
      { correctOption: 1 },
      round,
      {}
    );

    expect(players.a.answerHistory).toEqual({
      1: "correct",
      2: "wrong",
      3: "correct"
    });
  });

  it("marks the rounds the team has no entry for as missing", () => {
    const { team } = scoreTeamRound(
      { a: {} },
      answers(1),
      { correctOption: 1 },
      round,
      {}
    );

    expect(team.teamAnswerHistory[1]).toEqual(["missing"]);
    expect(team.teamAnswerHistory[2]).toEqual(["missing"]);
  });

  it("gives no streak bonus for a wrong answer after correct rounds", () => {
    const { team } = scoreTeamRound(
      { a: {} },
      answers(2),
      { correctOption: 1 },
      round,
      {
        teamScore: 200,
        teamAnswerHistory: { 1: ["correct", {}], 2: ["correct", {}] }
      }
    );

    expect(team).toMatchObject({
      teamCorrectScore: 0,
      teamStreakBonus: 0,
      teamScore: 200
    });
  });

  it("gives the streak bonus for a correct answer after correct rounds", () => {
    const { team } = scoreTeamRound(
      { a: {} },
      answers(1),
      { correctOption: 1 },
      round,
      {
        teamScore: 200,
        teamAnswerHistory: { 1: ["correct", {}], 2: ["correct", {}] }
      }
    );

    // Two correct rounds in a row before this one: 2 x 10 points.
    expect(team.teamStreakBonus).toBe(20);
  });
});

describe("roundScores", () => {
  const stored = (playerStates) => ({
    gameType: "versus-classic",
    players: { ann: {} },
    gameSettings: { timePerQuestion: 30 },
    gameState: {
      round: 1,
      lastUpdate: new Date("2030-01-01T00:00:00Z"),
      question: { correctOption: 1 },
      answers: {},
      playerStates
    }
  });

  it("keeps the state of a player who has left the lobby", () => {
    const left = { score: 70, correctScore: 0, absent: true };

    const written = roundScores(
      stored({ ann: { score: 0 }, bob: left }),
      new Date("2030-01-01T00:00:40Z")
    );

    expect(written["gameState.playerStates"].bob).toEqual(left);
  });
});
