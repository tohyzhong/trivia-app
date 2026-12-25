import { describe, expect, it } from "vitest";
import { isCorrect, scoreTeamRound, teamResult } from "../game/rules.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";

const doge = { correctOption: "Doge", aliases: ["doje"] };
const vote = (username, option) => ({ username, option });
const votesOf = (...options) =>
  options.map((option, i) => vote(`p${i + 1}`, option));

describe("isCorrect of a Knowledge answer with accepted spellings", () => {
  it.each(["doje", "DOJE!", "Doge"])("accepts %j", (typed) => {
    expect(isCorrect("knowledge", typed, doge)).toBe(true);
  });

  it("refuses a spelling that is not accepted", () => {
    expect(isCorrect("knowledge", "dojee", doge)).toBe(false);
  });

  it("refuses the spelling of a question that accepts none", () => {
    expect(isCorrect("knowledge", "doje", { correctOption: "Doge" })).toBe(
      false
    );
  });

  it("leaves Classic to the option number", () => {
    const classic = { correctOption: 2, aliases: ["doje"] };

    expect(isCorrect("classic", "doje", classic)).toBe(false);
    expect(isCorrect("classic", 2, classic)).toBe(true);
  });
});

describe("teamResult with accepted spellings", () => {
  it("counts the answer and its spellings as one group of votes", () => {
    const result = teamResult(
      votesOf("doje", "doje", "Doge"),
      "Doge",
      undefined,
      doge.aliases
    );

    expect(result).toEqual({
      correct: true,
      maxVotes: 3,
      votes: { doje: ["p1", "p2", "p3"] }
    });
  });

  it("lets the merged group outvote another answer", () => {
    const result = teamResult(
      votesOf("doje", "Doge", "Cheems"),
      "Doge",
      undefined,
      doge.aliases
    );

    expect(result.maxVotes).toBe(2);
    expect(result.correct).toBe(true);
  });

  it("is wrong when another answer leads", () => {
    const result = teamResult(
      votesOf("doje", "Cheems", "Cheems"),
      "Doge",
      undefined,
      doge.aliases
    );

    expect(result.correct).toBe(false);
  });
});

describe("scoreTeamRound with accepted spellings", () => {
  const opened = new Date("2030-01-01T00:00:00Z");
  const round = {
    format: "knowledge",
    number: 1,
    openedAt: opened,
    limitMs: 10000,
    now: new Date(opened.getTime() + 4000)
  };
  const players = { p1: {}, p2: {}, p3: {} };
  const allTyped = (option) =>
    scoreTeamRound(
      players,
      Object.fromEntries(
        Object.keys(players).map((name) => [name, { option }])
      ),
      doge,
      round,
      {}
    );

  it("pays an accepted spelling what it pays the answer", () => {
    // 100 * exp(-0.8 * (4 - 3) / 7) = 89 for both.
    expect(allTyped("doje").team.teamScore).toBe(89);
    expect(allTyped("Doge").team.teamScore).toBe(89);
    expect(allTyped("doje").players.p1.answerHistory[1]).toBe("correct");
  });
});

describe("the stored accepted spellings", () => {
  const stored = (aliases) =>
    new KnowledgeQuestion({
      question: "meme.jpg",
      correctOption: "Doge",
      difficulty: 1,
      ...(aliases && { aliases })
    });
  const refusal = (aliases) => stored(aliases).validateSync()?.errors ?? {};
  const spellings = (count) =>
    Array.from({ length: count }, (_, i) => `spelling ${i}`);

  it("is absent from a question that was given none", () => {
    expect(stored().toObject()).not.toHaveProperty("aliases");
  });

  it("holds up to 10 spellings of up to 60 characters, trimmed", () => {
    const question = stored([...spellings(9), ` ${"a".repeat(60)} `]);

    expect(question.validateSync()).toBeUndefined();
    expect(question.aliases[9]).toBe("a".repeat(60));
  });

  it.each([
    ["an eleventh spelling", spellings(11)],
    ["a spelling of 61 characters", ["a".repeat(61)]],
    ["a blank spelling", ["  "]]
  ])("refuses %s", (_name, aliases) => {
    expect(Object.keys(refusal(aliases))).not.toHaveLength(0);
  });
});
