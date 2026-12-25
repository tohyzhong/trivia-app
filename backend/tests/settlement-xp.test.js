import { describe, expect, it } from "vitest";
import { computeSettlements, progressUpdate } from "../game/settlement.js";
import { NOW, lobby, marks, settlementOf } from "./helpers/settlementLobby.js";

const played = (history, overrides = {}) =>
  lobby({
    settings: { numQuestions: 10 },
    playerStates: { a: { answerHistory: history } },
    ...overrides
  });

const countsOf = (finished) => computeSettlements(finished, NOW)[0].xp;

describe("the XP counts of a finished match", () => {
  it("counts a wrong answer as answered and a skipped round as not", () => {
    expect(countsOf(played(marks(3, 2, 5)))).toEqual({
      answered: 5,
      total: 10,
      correct: 3
    });
  });

  it.each(["versus-classic", "coop-classic"])(
    "are the same for the winner and the loser of a %s match",
    (gameType) => {
      const history = marks(6, 4);
      const settlements = computeSettlements(
        lobby({
          gameType,
          settings: { numQuestions: 10 },
          roster: ["a", "b"],
          team: { teamScore: 900 },
          playerStates: {
            a: { score: 900, answerHistory: history },
            b: { score: 100, answerHistory: history }
          }
        }),
        NOW
      );

      const counts = { answered: 10, total: 10, correct: 6 };
      expect(settlementOf("a", settlements).xp).toEqual(counts);
      expect(settlementOf("b", settlements).xp).toEqual(counts);
    }
  );

  it("keeps the marks of a player who left", () => {
    const left = played({}, {});
    left.gameState.playerStates.a = {
      absent: true,
      answerHistory: marks(2, 1, 7)
    };

    expect(countsOf(left)).toEqual({ answered: 3, total: 10, correct: 2 });
  });

  it("are none for a guest's match", () => {
    expect(countsOf({ ...played(marks(10)), guest: true })).toBeNull();
  });

  it.each([
    ["are absent", undefined],
    ["hold no question count", {}],
    ["hold a count of 0", { numQuestions: 0 }],
    ["hold a count that is text", { numQuestions: "10" }],
    ["hold fewer questions than were answered", { numQuestions: 3 }]
  ])("are none when the settings %s", (_, gameSettings) => {
    const finished = { ...played(marks(4, 0)), gameSettings };

    expect(countsOf(finished)).toBeNull();
  });
});

const TODAY = "2026-01-01";

// The XP a match of `history` over `total` questions pays after `before` questions that day.
const gained = (history, { total = 10, before = 0, prestige = 0 } = {}) => {
  const finished = played(history, { settings: { numQuestions: total } });
  const stored = { day: TODAY, questionsToday: before, prestige };
  return progressUpdate(stored, countsOf(finished), NOW).xpGained;
};

const six = marks(6, 4);

describe("the XP a settled match adds", () => {
  it.each([
    ["the day's first match, won or lost", six, {}, 100],
    ["the fifth match, the last at full rate", six, { before: 40 }, 50],
    ["the sixth match", six, { before: 50 }, 42.5],
    ["the twelfth match", six, { before: 110 }, 16.0288544140625],
    ["the fourteenth match", six, { before: 130 }, 11.580847314160156],
    ["the fifteenth match, at the floor", six, { before: 140 }, 10],
    ["the twentieth match, at the floor", six, { before: 190 }, 10],
    ["4 of 10 answered, all correct", marks(4, 0, 6), {}, 70],
    ["nothing answered", marks(0, 0, 10), {}, 0],
    ["half answered", marks(3, 2, 5), { before: 10 }, 35],
    ["a 50-question match", marks(50), { total: 50 }, 400],
    [
      "a 50-question match late in the day",
      marks(50),
      { total: 50, before: 30 },
      293.06375
    ],
    ["a 5-question match", marks(5), { total: 5 }, 85],
    ["a first match at prestige 1", six, { prestige: 1 }, 150],
    ["a sixth match at prestige 1", six, { before: 50, prestige: 1 }, 63.75],
    ["a first match at prestige 10", six, { prestige: 10 }, 600],
    [
      "a 15-question match across two positions",
      marks(12, 3),
      { total: 15, before: 50 },
      72.675
    ],
    ["a count that ends between matches", six, { before: 55 }, 36.125],
    [
      "a ninth question after ten short matches",
      marks(9),
      { total: 9, before: 90 },
      27.9534346875
    ],
    ["all answers wrong", marks(0, 10), {}, 70],
    ["4 of 10 answered, all wrong", marks(0, 4, 6), {}, 0],
    ["Quick Draw, 7 correct", marks(7, 3), {}, 105],
    ["Lives, out after 4 answers", marks(3, 1, 6), { before: 10 }, 15],
    ["Lives, the survivor", marks(7, 3), { before: 10 }, 55],
    [
      "Lives ended after 5 rounds, the survivor",
      marks(3, 2),
      { total: 5, before: 10 },
      25
    ],
    [
      "Lives ended after 5 rounds, out after 2",
      marks(1, 1, 3),
      { total: 5, before: 10 },
      5
    ],
    ["Rare Hunt with 8 answers listed", marks(8, 2), { before: 50 }, 51],
    ["Meme 20 Questions, 3 of 5 solved", marks(3, 2), { total: 5 }, 75],
    ["a solved Daily Meme", marks(1), { total: 1 }, 57],
    ["an unsolved Daily Meme", marks(0, 1), { total: 1, before: 10 }, 2],
    ["a team member with 6 own answers", six, { before: 20 }, 50],
    ["10 correct on the day's first match", marks(10), {}, 120]
  ])("for %s", (_, history, options, expected) => {
    expect(gained(history, options)).toBeCloseTo(expected, 9);
  });

  const counts = { answered: 10, total: 10, correct: 6 };

  it("starts a new day's count at midnight UTC", () => {
    const late = progressUpdate(
      undefined,
      counts,
      new Date("2026-03-01T23:59:59Z")
    );
    const next = progressUpdate(
      late.progress,
      counts,
      new Date("2026-03-02T00:00:01Z")
    );

    expect([late.xpGained, next.xpGained]).toEqual([100, 100]);
    expect(next.progress).toMatchObject({
      day: "2026-03-02",
      questionsToday: 10
    });
  });

  it("counts the questions of a paying match and versions the record", () => {
    const stored = { day: TODAY, questionsToday: 20, v: 7 };

    expect(progressUpdate(stored, counts, NOW).progress).toMatchObject({
      day: TODAY,
      questionsToday: 30,
      v: 8
    });
  });

  it("leaves the day and its count alone when a match pays nothing", () => {
    const stored = { day: "2025-12-31", questionsToday: 20, v: 7 };
    const idle = { answered: 0, total: 10, correct: 0 };

    const after = progressUpdate(stored, idle, NOW);

    expect(after.xpGained).toBe(0);
    expect(after.progress).toMatchObject({
      day: "2025-12-31",
      questionsToday: 20
    });
    expect(progressUpdate(after.progress, counts, NOW).xpGained).toBe(100);
  });

  it("lists every level reached with its coins", () => {
    // 400 XP from level 1: 100 + 125 + 150 = 375, so level 4 with 25 left.
    const after = progressUpdate(
      undefined,
      { answered: 50, total: 50, correct: 50 },
      NOW
    );

    expect(after).toMatchObject({
      levelUps: [2, 3, 4],
      coins: 75,
      unlocks: []
    });
    expect(after.progress).toMatchObject({ level: 4, xp: 25, prestige: 0 });
  });

  it("gives the unlock of a level passed", () => {
    const after = progressUpdate({ level: 4, xp: 170 }, counts, NOW);

    expect(after).toMatchObject({
      levelUps: [5],
      coins: 25,
      unlocks: ["level-5"]
    });
  });
});
