import { describe, expect, it } from "vitest";
import { crowdPoints, crowdRound, matchAnswer } from "../game/crowd.js";
import { computeSettlements } from "../game/settlement.js";
import CrowdAnswer from "../models/CrowdAnswer.js";
import Prompt from "../models/Prompt.js";
import prompts from "../scripts/fixtures/prompts.json" with { type: "json" };
import { NOW, lobby, settlementOf } from "./helpers/settlementLobby.js";

const [cats] = prompts;
const TIERS = ["common", "uncommon", "rare", "super_rare", "krillion"];

// One round of the cat prompt, `typed` being each player's answer (null for none).
const catRound = (typed, ruleset = "rarehunt") => {
  const names = Object.keys(typed);
  return crowdRound(
    Object.fromEntries(names.map((name) => [name, {}])),
    Object.fromEntries(
      names
        .filter((name) => typed[name] !== null)
        .map((name) => [name, { option: typed[name] }])
    ),
    cats,
    { ruleset, number: 1 }
  );
};

// What a match of `tiers`, one listed answer a round, leaves a player with.
const matchOf = (ruleset, tiers, rounds = tiers.length) => {
  let players = { a: {} };
  tiers.forEach((tier, i) => {
    const prompt = { answers: [{ name: "Maru", aliases: [], tier }] };
    ({ players } = crowdRound(players, { a: { option: "maru" } }, prompt, {
      ruleset,
      number: i + 1
    }));
  });
  const [settled] = computeSettlements(
    lobby({
      gameType: "solo-knowledge",
      settings: { numQuestions: rounds, ruleset },
      playerStates: players
    }),
    NOW
  );
  return { score: players.a.score, coins: settled.currency };
};

describe("an answer to a prompt", () => {
  it.each([
    ["rarehunt", [10, 30, 60, 100, 200]],
    ["crowdmatch", [100, 75, 50, 25, 10]]
  ])("is worth its tier's points in %s", (ruleset, points) => {
    expect(TIERS.map((tier) => crowdPoints(ruleset, tier))).toEqual(points);
  });

  it.each(["Grumpy cat", "grumpycat", "GRUMPY-CAT!"])(
    "typed as %s is the listed Grumpy Cat",
    (typed) => {
      expect(matchAnswer(cats, typed).name).toBe("Grumpy Cat");
    }
  );

  it("that is not on the list matches nothing", () => {
    expect(matchAnswer(cats, "Cat")).toBeNull();
  });
});

describe("a crowd round", () => {
  it("pays a rare answer 60 however many players agree on it", () => {
    const alone = catRound({ a: "Keyboard Cat" });
    const agreed = catRound({
      a: "Keyboard Cat",
      b: "keyboard cat",
      c: "KeyboardCat",
      d: "Keyboard Cat"
    });

    expect(alone.players.a.score).toBe(60);
    expect(Object.values(agreed.players).map((p) => p.score)).toEqual([
      60, 60, 60, 60
    ]);
    expect(catRound({ a: "Maru" }).players.a.score).toBe(100);
    expect(catRound({ a: "Keyboard Cat" }, "crowdmatch").players.a.score).toBe(
      50
    );
  });

  it("marks listed correct, unlisted wrong and none missing", () => {
    const { players } = catRound({ a: "Nyan Cat", b: "Cat", c: null });

    expect(players).toEqual({
      a: {
        score: 30,
        correctScore: 30,
        streakBonus: 0,
        answerHistory: { 1: "correct" }
      },
      b: {
        score: 0,
        correctScore: 0,
        streakBonus: 0,
        answerHistory: { 1: "wrong" }
      },
      c: {
        score: 0,
        correctScore: 0,
        streakBonus: 0,
        answerHistory: { 1: "missing" }
      }
    });
  });

  it("reveals only the answers given, unlisted ones last", () => {
    const { reveal } = catRound({
      a: "Cat",
      b: "Cat Bread",
      c: "grumpycat",
      d: "cat!",
      e: null
    });

    expect(reveal).toEqual([
      { name: "Grumpy Cat", tier: "common", points: 10, players: ["c"] },
      { name: "Cat Bread", tier: "krillion", points: 200, players: ["b"] },
      { name: "Cat", tier: null, points: 0, players: ["a", "d"] }
    ]);
  });
});

describe("the coins of a crowd match", () => {
  const eight = [
    ...Array(4).fill("common"),
    "uncommon",
    "uncommon",
    "rare",
    "super_rare"
  ];

  it.each([
    ["rarehunt", eight, 260, 2],
    ["crowdmatch", eight, 625, 6],
    ["rarehunt", Array(10).fill("krillion"), 2000, 20],
    ["crowdmatch", Array(10).fill("common"), 1000, 10]
  ])("follow the %s score", (ruleset, tiers, score, coins) => {
    expect(matchOf(ruleset, tiers, 10)).toEqual({ score, coins });
  });

  it("pay two accounts of one person what two honest players get", () => {
    const typed = "Cat Bread";
    const coinsOf = (names) => {
      const { players } = catRound(
        Object.fromEntries(names.map((name) => [name, typed]))
      );
      const settled = computeSettlements(
        lobby({
          gameType: "versus-knowledge",
          settings: { numQuestions: 1, ruleset: "rarehunt" },
          roster: names,
          playerStates: players
        }),
        NOW
      );
      return names.map((name) => settlementOf(name, settled).currency);
    };

    // 200 points pay 2 coins to each account, the same as to a player alone.
    expect(coinsOf(["a", "b"])).toEqual([2, 2]);
    expect(matchOf("rarehunt", ["krillion"]).coins).toBe(2);
  });

  it("add no leaderboard or accuracy counter", () => {
    const { players } = catRound({ a: "Maru", b: "Cat" });
    const settled = computeSettlements(
      lobby({
        gameType: "versus-knowledge",
        settings: { numQuestions: 1, ruleset: "rarehunt" },
        roster: ["a", "b"],
        playerStates: players
      }),
      NOW
    );

    expect(settled.map((s) => s.inc)).toEqual([{}, {}]);
    expect(settlementOf("a", settled).entry.correctNumber).toBe(1);
  });
});

const answer = (name, tier = "common", aliases = []) => ({
  name,
  tier,
  aliases
});

// `count` answers with distinct names.
const answers = (count) =>
  Array.from({ length: count }, (_, i) => answer(`Meme ${i}`));

const prompt = (fields = {}) =>
  new Prompt({
    question: "Name a meme with a cat",
    answers: answers(3),
    ...fields
  }).validate();

describe("a stored prompt", () => {
  it.each([
    ["140 characters and 3 answers", { question: "q".repeat(140) }],
    ["40 answers", { answers: answers(40) }],
    [
      "5 aliases and names of 60 characters",
      {
        answers: [
          answer("n".repeat(60), "krillion", ["a", "b", "c", "d", "e"]),
          ...answers(2)
        ]
      }
    ]
  ])("accepts %s", async (_, fields) => {
    await expect(prompt(fields)).resolves.toBeUndefined();
  });

  it.each([
    ["141 characters", { question: "q".repeat(141) }],
    ["2 answers", { answers: answers(2) }],
    ["41 answers", { answers: answers(41) }],
    ["a name of 61 characters", { name: "n".repeat(61) }],
    ["a blank name", { name: "  " }],
    ["a 6th alias", { aliases: ["a", "b", "c", "d", "e", "f"] }],
    ["an alias of 61 characters", { aliases: ["a".repeat(61)] }],
    ["a tier outside the five", { tier: "legendary" }],
    ["two answers of one name", { name: "MEME 1!" }],
    ["an alias another answer is called", { aliases: ["meme-1"] }]
  ])("refuses %s", async (_, fields) => {
    const { question, answers: list, ...first } = fields;
    const bad = list ?? [{ ...answer("Other"), ...first }, ...answers(3)];

    await expect(
      prompt({ ...(question && { question }), answers: bad })
    ).rejects.toThrow();
  });
});

describe("a stored crowd answer", () => {
  it("is one per account and prompt", async () => {
    const row = { prompt: new Prompt()._id, user: "a", at: new Date() };
    await CrowdAnswer.create(row);

    await expect(CrowdAnswer.create(row)).rejects.toThrow(/duplicate key/);
  });
});
