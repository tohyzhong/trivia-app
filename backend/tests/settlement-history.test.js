import { describe, expect, it } from "vitest";
import { computeSettlements } from "../game/settlement.js";
import { NOW, lobby } from "./helpers/settlementLobby.js";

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
