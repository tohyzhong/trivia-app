import { describe, expect, it } from "vitest";
import { computeSettlements, matchResults } from "../game/settlement.js";
import { balanceOf } from "../game/wallet.js";
import { publicGameState } from "../game/publicState.js";
import { countedRounds } from "../game/rulesets.js";
import { addQuestions, createLives, playRounds } from "./helpers/livesMatch.js";
import {
  BASE_CURRENCY,
  givePlayersCurrency,
  profileOf
} from "./helpers/finishedMatch.js";
import { NOW, lobby, settlementOf } from "./helpers/settlementLobby.js";

const marks = (...list) =>
  Object.fromEntries(
    list.map((right, i) => [i + 1, right ? "correct" : "wrong"])
  );

// Three players, two lives each: c went out on question 2 and b on question 5, which left a. b has
// more points than a, so points alone would have put b first.
const threePlayers = (settings = {}) =>
  lobby({
    gameType: "versus-knowledge",
    settings: { numQuestions: 10, ruleset: "lives", lives: 2, ...settings },
    round: 5,
    roster: ["a", "b", "c"],
    playerStates: {
      a: { score: 300, answerHistory: marks(true, true, false, false, true) },
      b: {
        score: 500,
        answerHistory: marks(false, true, false, true, false),
        out: true,
        outRound: 5
      },
      c: {
        score: 0,
        answerHistory: marks(false, false),
        out: true,
        outRound: 2
      }
    }
  });

const overall = (settlement, counter) =>
  settlement.inc[`leaderboardStats.knowledge.versus.overall.${counter}`];
describe("settling a Last Meme Standing match", () => {
  const settle = () => {
    const settlements = computeSettlements(threePlayers(), NOW);
    return ["a", "b", "c"].map((name) => settlementOf(name, settlements));
  };

  it("counts the regular questions that were played", () => {
    expect(countedRounds(threePlayers())).toBe(5);
    expect(countedRounds({ ...threePlayers(), gameState: { round: 12 } })).toBe(
      10
    );
  });

  it("places the last one standing first, then by when each went out", () => {
    const [a, b, c] = settle();

    expect([a, b, c].map((s) => [s.entry.state, s.entry.color])).toEqual([
      ["1st", "win"],
      ["2nd", "lose"],
      ["3rd", "lose"]
    ]);
    expect([a, b, c].map((s) => overall(s, "wonMatches"))).toEqual([1, 0, 0]);
  });

  it("counts no question against a player who had gone out before it", () => {
    const [a, , c] = settle();

    expect(overall(a, "total")).toBe(5);
    expect(overall(c, "total")).toBe(2);
    expect(c.result.accuracy).toEqual({ correct: 0, played: 2 });
    expect(c.result.rounds).toEqual(["wrong", "wrong"]);
    expect(c.entry.totalPlayed).toBe(2);
  });

  it("counts the win against those who answered half the counted questions", () => {
    const [a, b, c] = settle();

    // Half of 5, rounded up, is 3: b answered 5 and c only 2.
    expect([a, b, c].map((s) => s.rivals)).toEqual([["b"], [], []]);
  });

  const sentPlaces = (finished) => {
    const { lastMatch } = publicGameState({
      gameType: finished.gameType,
      gameState: { lastMatch: matchResults(finished, NOW) }
    });
    return Object.fromEntries(
      Object.entries(lastMatch).map(([name, line]) => [name, line.place])
    );
  };

  it("sends the players each place, the winner first with fewer points", () => {
    expect(sentPlaces(threePlayers())).toEqual({ a: 1, b: 2, c: 3 });
  });

  it("sends no place where points alone decide it", () => {
    expect(sentPlaces(threePlayers({ ruleset: "points" }))).toEqual({
      a: undefined,
      b: undefined,
      c: undefined
    });
  });

  it("pays the coins Points pays for the same scores", () => {
    const coins = (settings) =>
      computeSettlements(threePlayers(settings), NOW).map((s) => s.currency);

    expect(coins()).toEqual([3, 5, 0]);
    expect(coins({ ruleset: "points" })).toEqual([3, 5, 0]);
  });

  it("shares first place between those still in after sudden death", () => {
    const state = (score) => ({
      score,
      answerHistory: marks(true, true, true)
    });
    const settlements = computeSettlements(
      lobby({
        gameType: "versus-knowledge",
        settings: { ruleset: "lives" },
        round: 8,
        roster: ["a", "b"],
        playerStates: { a: state(300), b: state(200) }
      }),
      NOW
    );

    expect(settlements.map((s) => [s.entry.state, s.rivals])).toEqual([
      ["1st", ["b"]],
      ["1st", ["a"]]
    ]);
    expect(settlements.map((s) => s.entry.totalPlayed)).toEqual([3, 3]);
  });
});
describe("a win for those who share first place", () => {
  const settle = (scores) =>
    computeSettlements(
      lobby({
        gameType: "versus-knowledge",
        settings: { ruleset: "lives" },
        round: 8,
        roster: ["a", "b"],
        playerStates: Object.fromEntries(
          scores.map((score, i) => [
            ["a", "b"][i],
            { score, answerHistory: marks(score > 0, false, false) }
          ])
        )
      }),
      NOW
    );
  const credited = (settlements) =>
    settlements.map((s) => [s.entry.state, overall(s, "wonMatches"), s.rivals]);

  it("goes to nobody when both got every answer wrong", () => {
    expect(credited(settle([0, 0]))).toEqual([
      ["1st", 0, []],
      ["1st", 0, []]
    ]);
  });

  it("goes to the one of them who has a score", () => {
    expect(credited(settle([40, 0]))).toEqual([
      ["1st", 1, ["b"]],
      ["1st", 0, []]
    ]);
  });
});
describe("a match that sudden death decided", () => {
  it("pays and records the regular questions only", async () => {
    const match = await createLives({ numQuestions: 3 }, 2);
    await addQuestions(1);
    await givePlayersCurrency(match);
    await match.start();
    await playRounds(match, [
      [true, false],
      [false, true],
      [true, true]
    ]);
    const before = (await match.document()).gameState.playerStates;

    await playRounds(match, [[true, false]]);

    for (const [player, state] of [
      [match.players[0], "1st"],
      [match.players[1], "2nd"]
    ]) {
      const profile = await profileOf(player);
      const currency = balanceOf(profile);
      const { matchHistory } = profile;
      const { score } = before[player.username];
      expect(currency).toBe(BASE_CURRENCY + Math.floor(score / 100));
      expect(matchHistory[0]).toMatchObject({ state, totalPlayed: 3 });
      expect(Object.keys(matchHistory[0].answerHistory)).toEqual([
        "1",
        "2",
        "3"
      ]);
    }
  });
});
describe("a win in a match that ended before half of the set questions", () => {
  const ended = (second) =>
    computeSettlements(
      lobby({
        gameType: "versus-knowledge",
        settings: { numQuestions: 10, ruleset: "lives", lives: 1 },
        round: 1,
        roster: ["a", "b"],
        playerStates: {
          a: { score: 100, answerHistory: marks(true) },
          b: { score: 0, answerHistory: marks(false), ...second }
        }
      }),
      NOW
    );
  const credited = (settlements) =>
    settlements.map((s) => [s.entry.state, overall(s, "wonMatches"), s.rivals]);

  it("is counted against nobody when the last life was lost on question 1", () => {
    expect(credited(ended({ out: true, outRound: 1 }))).toEqual([
      ["1st", 0, []],
      ["2nd", 0, []]
    ]);
  });

  it("is counted against nobody when the rival left in the first intermission", () => {
    expect(
      credited(ended({ out: true, outRound: 1, absent: true, quit: true }))
    ).toEqual([
      ["1st", 0, []],
      ["2nd", 0, []]
    ]);
  });

  it("still shortens the record of the rounds that were played", () => {
    const [a] = ended({ out: true, outRound: 1 });

    expect(a.entry.totalPlayed).toBe(1);
    expect(overall(a, "total")).toBe(1);
  });

  it("is counted when half of the set questions were played by both", () => {
    const answered = marks(true, true, false, true, true);
    const [a, b] = computeSettlements(
      lobby({
        gameType: "versus-knowledge",
        settings: { numQuestions: 10, ruleset: "lives", lives: 3 },
        round: 5,
        roster: ["a", "b"],
        playerStates: {
          a: { score: 400, answerHistory: answered },
          b: {
            score: 100,
            answerHistory: marks(false, false, true, false, false),
            out: true,
            outRound: 5
          }
        }
      }),
      NOW
    );

    expect([a.rivals, b.rivals]).toEqual([["b"], []]);
  });
});
describe("the bar of a counted win in a Last Meme Standing match", () => {
  // The match ran `ran` questions, a answered all of them and b all but `answered` of them;
  // `left` makes b a player who quit half a question before the last one closed, and `round`
  // names the round the match stopped on, past the set questions when sudden death ran.
  const rival = (ran, { answered = ran, left = false, round = ran } = {}) =>
    computeSettlements(
      lobby({
        gameType: "versus-knowledge",
        settings: { numQuestions: 10, ruleset: "lives", lives: 3 },
        round,
        roster: ["a", "b"],
        playerStates: {
          a: { score: 400, answerHistory: marks(...Array(ran).fill(true)) },
          b: {
            score: 0,
            answerHistory: marks(...Array(answered).fill(false)),
            out: true,
            outRound: left ? round - 0.5 : round,
            ...(left && { absent: true, quit: true })
          }
        }
      }),
      NOW
    )[0].rivals;

  // The match must have run at least 3 questions, and the rival answered half of them, at
  // least 2 — half of what ran, rounded up: a match of 4 needs 2 answered, one of 5 needs 3.
  it.each([
    [2, 2, []],
    [3, 3, ["b"]],
    [4, 4, ["b"]],
    [5, 5, ["b"]],
    [4, 1, []],
    [4, 2, ["b"]],
    [5, 2, []],
    [5, 3, ["b"]]
  ])(
    "with %i questions run, a rival who answered %i counts %j",
    (ran, answered, rivals) => {
      expect(rival(ran, { answered })).toEqual(rivals);
    }
  );

  // Sudden death is no counted rounds: the bar stays on the 10 regular questions.
  it.each([
    [4, []],
    [5, ["b"]]
  ])(
    "after sudden death, a rival who answered %i of them counts %j",
    (answered, rivals) => {
      expect(rival(10, { answered, round: 12 })).toEqual(rivals);
    }
  );

  // A rival who left answers for what they answered before leaving, as the record keeps it.
  it("counts a rival who answered enough of the match before leaving", () => {
    expect(rival(5, { answered: 4, left: true })).toEqual(["b"]);
  });

  it("counts nothing for a rival who left after one answer", () => {
    expect(rival(5, { answered: 1, left: true })).toEqual([]);
  });
});
describe("the record of a player who left a Last Meme Standing match", () => {
  const settle = (leaver) =>
    computeSettlements(
      lobby({
        gameType: "versus-knowledge",
        settings: { numQuestions: 10, ruleset: "lives", lives: 3 },
        round: 4,
        roster: ["a", "b"],
        playerStates: {
          a: { score: 400, answerHistory: marks(true, true, false, true) },
          b: { score: 100, answerHistory: marks(true), absent: true, ...leaver }
        }
      }),
      NOW
    )[1];

  it("counts the questions skipped after leaving as missed", () => {
    const b = settle({ out: true, outRound: 1, quit: true });

    expect(b.entry.totalPlayed).toBe(4);
    expect(overall(b, "total")).toBe(4);
    expect(b.result.accuracy).toEqual({ correct: 1, played: 4 });
    expect(b.result.rounds).toEqual(["right", "none", "none", "none"]);
  });

  it("ends at the question a player was put out on, when they left afterwards", () => {
    const b = settle({ out: true, outRound: 2 });

    expect(b.entry.totalPlayed).toBe(2);
    expect(b.result.accuracy).toEqual({ correct: 1, played: 2 });
  });
});
describe("shared first place among three who all stay in", () => {
  it("credits each of them a win against the other two", () => {
    const state = (score) => ({
      score,
      answerHistory: marks(true, true, true)
    });
    const settlements = computeSettlements(
      lobby({
        gameType: "versus-knowledge",
        settings: { ruleset: "lives" },
        round: 8,
        roster: ["a", "b", "c"],
        playerStates: { a: state(300), b: state(200), c: state(100) }
      }),
      NOW
    );

    expect(
      settlements.map((s) => [
        s.entry.state,
        overall(s, "wonMatches"),
        s.rivals
      ])
    ).toEqual([
      ["1st", 1, ["b", "c"]],
      ["1st", 1, ["a", "c"]],
      ["1st", 1, ["a", "b"]]
    ]);
  });
});
