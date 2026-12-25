import { describe, expect, it } from "vitest";
import { readingWindowMs } from "../game/quickDraw.js";
import { roundScores } from "../game/roundScores.js";
import { computeSettlements } from "../game/settlement.js";
import { NOW, lobby } from "./helpers/settlementLobby.js";

const QUESTIONS = 10;
const RIGHT_BY_CHANCE = 1 / 4;
const QUESTION = { question: "Which one?", correctOption: 1 };

// The coins the rules pay a solo Classic player who answers each question the moment it opens,
// right where `rights` says so.
function coinsOfInstantMatch(ruleset, rights) {
  const openedAt = new Date(0);
  const gameSettings = {
    numQuestions: QUESTIONS,
    timePerQuestion: 30,
    ruleset
  };
  let playerStates = { a: {} };
  rights.forEach((right, i) => {
    const scored = roundScores(
      {
        gameType: "solo-classic",
        players: { a: {} },
        gameSettings,
        gameState: {
          playerStates,
          round: i + 1,
          lastUpdate: openedAt,
          readingMs: readingWindowMs(QUESTION, "classic"),
          question: QUESTION,
          answers: { a: { option: right ? 1 : 2, at: openedAt } }
        }
      },
      openedAt
    );
    playerStates = scored["gameState.playerStates"];
  });
  const [settled] = computeSettlements(
    lobby({
      settings: gameSettings,
      questionCategories: Array(QUESTIONS).fill("General"),
      playerStates
    }),
    NOW
  );
  return settled.currency;
}

// The exact expectation over every pattern of right and wrong answers, so over 0 to 10 right.
function expectedCoins(ruleset) {
  let expected = 0;
  for (let pattern = 0; pattern < 2 ** QUESTIONS; pattern++) {
    const rights = Array.from(
      { length: QUESTIONS },
      (_, i) => (pattern & (1 << i)) !== 0
    );
    const chance = rights.reduce(
      (p, right) => p * (right ? RIGHT_BY_CHANCE : 1 - RIGHT_BY_CHANCE),
      1
    );
    expected += chance * coinsOfInstantMatch(ruleset, rights);
  }
  return expected;
}

describe("coins for guessing every question at once", () => {
  it("pay in Quick Draw at most 1.2 times what they pay in Points", () => {
    const points = expectedCoins("points");
    const quickDraw = expectedCoins("quickdraw");

    expect(points).toBeGreaterThan(0);
    expect(quickDraw).toBeLessThanOrEqual(1.2 * points);
  });
});
