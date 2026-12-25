import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { progressUpdate } from "../game/settlement.js";
import { applyXp, emptyProgress, matchXp } from "../game/progression.js";
import { coinsFor } from "../game/rules.js";
import { coinsOwed, payout } from "../game/matchAmounts.js";
import { crowdPoints } from "../game/crowd.js";
import {
  BANK_SETTINGS,
  COIN_CEILING,
  bankLobbyOf,
  honestBank,
  honestPrompts,
  honestTwentyq,
  perfect,
  playPrompts,
  playTwentyq,
  promptDocs,
  finished,
  seats,
  settled,
  sides
} from "./helpers/collusion.js";
import { NOW } from "./helpers/settlementLobby.js";

// The standing anti-collusion rule: no account earns more XP or coins than the most
// honest play of its mode allows, and the accepted multi-account limit cannot grow.
// Expected values are hand arithmetic from the chosen figures, never from the
// functions under test. Truths already pinned once elsewhere are not repeated here: the counted
// win bars (settlement-wins, lives-settlement, squads-settlement), the M1-M7 vectors through
// progressUpdate (settlement-xp), the co-op premise (settlement-coop), the win daily cap
// (settlement-wins), the coins split earned vs bought (settlement) and the crowd record once per
// account per prompt (crowd-record).

describe("every account stays within the honest ceiling of its mode", () => {
  // 9 x 100 + 2 x 50 bank families, 100 prompt lobbies and 100 Twenty Questions lobbies:
  // 1,100 generated matches in all.
  it.each([
    ["points, solo classic", "solo-classic", {}, 1, 100],
    ["points, versus classic", "versus-classic", {}, 2, 100],
    ["points, versus knowledge", "versus-knowledge", {}, 3, 100],
    ["co-op classic", "coop-classic", {}, 3, 100],
    ["Quick Draw, classic", "solo-classic", { ruleset: "quickdraw" }, 2, 100],
    [
      "Quick Draw, knowledge",
      "versus-knowledge",
      { ruleset: "quickdraw" },
      2,
      100
    ],
    [
      "Last Meme Standing",
      "versus-classic",
      { ruleset: "lives", lives: 3 },
      3,
      100
    ],
    ["teams, points", "versus-classic", { teams: true }, 4, 50],
    [
      "teams, Quick Draw",
      "versus-classic",
      { teams: true, ruleset: "quickdraw" },
      4,
      50
    ]
  ])("%s", (_label, gameType, patch, players, runs) => {
    const settings = { ...BANK_SETTINGS, ...patch };
    const ruleset = settings.ruleset ?? "points";
    fc.assert(honestBank(gameType, settings, players, COIN_CEILING[ruleset]), {
      numRuns: runs
    });
  });

  it.each([
    ["Rare Hunt", "rarehunt", "krillion", 20],
    ["Crowd Match", "crowdmatch", "common", 10]
  ])("%s", (_label, ruleset, tier, ceilingCoins) => {
    fc.assert(honestPrompts(ruleset, tier, ceilingCoins), { numRuns: 100 });
  });

  it("Meme 20 Questions", () => {
    fc.assert(honestTwentyq(), { numRuns: 100 });
  });
});

describe("the honest ceiling is reached, so the property is not empty (C7)", () => {
  // 100 points a question plus a streak bonus of 10 to 50 from the second: 1,350 points.
  it.each([
    ["Points", "solo-classic", "points", 1],
    ["Last Meme Standing", "versus-classic", "lives", 2],
    ["teams", "versus-classic", "points", 4]
  ])(
    "%s pays a perfect match 13 coins",
    (label, gameType, ruleset, players) => {
      const settings = {
        ...BANK_SETTINGS,
        ...(ruleset !== "points" && { ruleset })
      };
      if (ruleset === "lives") settings.lives = 3;
      if (label === "teams") settings.teams = true;
      const extraOf = (names) =>
        label === "teams"
          ? { squads: { A: names.slice(0, 2), B: names.slice(2) } }
          : {};
      const fin = bankLobbyOf(
        gameType,
        settings,
        players,
        perfect(players, 10),
        extraOf
      );
      for (const { currency } of settled(fin)) expect(currency).toBe(13);
    }
  );

  // 800 coin points a question, 8,000 in all; floor(8,000 / 6 / 100) = 13.
  it("a perfect Quick Draw match pays its 13 coins from 8,000 coin points", () => {
    const settings = { ...BANK_SETTINGS, ruleset: "quickdraw" };
    const [{ currency }] = settled(
      bankLobbyOf("solo-classic", settings, 1, perfect(1, 10))
    );
    expect(currency).toBe(13);
  });

  it.each([
    ["Rare Hunt", "rarehunt", "krillion", 20],
    ["Crowd Match", "crowdmatch", "common", 10]
  ])("%s", (_label, ruleset, tier, coins) => {
    const settings = { ...BANK_SETTINGS, ruleset };
    const names = seats(2);
    const docs = promptDocs("Listed answer", tier, 10);
    const states = playPrompts(settings, names, docs, () => ({
      p1: { option: "Listed answer" },
      p2: { option: "Listed answer" }
    }));
    // 10 x 200 = 2,000 points, 10 x 100 = 1,000: the tier points of the chosen figures.
    for (const { currency } of settled(
      finished("solo-knowledge", settings, names, states, { promptDocs: docs })
    ))
      expect(currency).toBe(coins);
  });

  // Solving at once leaves 20 questions: 100 + 5 x 20 = 200 a meme, 1,000 for 5.
  it("Meme 20 Questions pays 5 solved memes 10 coins", () => {
    const settings = {
      numQuestions: 5,
      timePerQuestion: 120,
      ruleset: "twentyq"
    };
    const names = seats(2);
    const states = playTwentyq(settings, names, () => ({
      asked: [],
      guesses: {},
      solved: { p1: { left: 20 }, p2: { left: 20 } }
    }));
    for (const { currency } of settled(
      finished("solo-knowledge", settings, names, states)
    ))
      expect(currency).toBe(10);
  });

  it("pays a perfect first match 120 XP at P0 and 720 at P10", () => {
    const counts = { answered: 10, total: 10, correct: 10 };
    expect(progressUpdate(undefined, counts, NOW).xpGained).toBe(120);
    expect(progressUpdate({ prestige: 10 }, counts, NOW).xpGained).toBe(720);
  });
});

describe("a win, a team win and a Quick Draw rank add no XP and no coins", () => {
  const xpOf = (settlement) =>
    progressUpdate(undefined, settlement.xp, NOW).xpGained;

  it("a losing account earns the XP and coins its own answers allow (C2, M7)", () => {
    // Both answer every question right; A in 1 s, B in 5 s (94 points a question).
    const [winner, loser] = settled(
      bankLobbyOf("versus-classic", BANK_SETTINGS, 2, sides(1, 5))
    );
    // A: 1,350 points, B: 1,290 — the coins of their own scores, win or lose.
    expect([winner.currency, loser.currency]).toEqual([13, 12]);
    expect([xpOf(winner), xpOf(loser)]).toEqual([120, 120]);
    // Two honest solo accounts with the same answers earn the same 240 XP for the pair.
    const solo = (seconds) =>
      settled(
        bankLobbyOf("solo-classic", BANK_SETTINGS, 1, perfect(1, 10, seconds))
      )[0];
    expect(xpOf(solo(1)) + xpOf(solo(5))).toBe(240);
  });

  it("a Quick Draw rank part pays no coins", () => {
    const settings = { ...BANK_SETTINGS, ruleset: "quickdraw" };
    // Tied at 2.1 s: 796 coin points a question, 100 rank points a question for both.
    const [pair] = settled(
      bankLobbyOf("versus-classic", settings, 2, perfect(2, 10, 2.1))
    );
    const [alone] = settled(
      bankLobbyOf("solo-classic", settings, 1, perfect(1, 10, 2.1))
    );
    // 8,000 coin points either way: floor(8,000 / 6 / 100) = 13 coins, rank or no rank.
    expect([pair.result.score, alone.result.score]).toEqual([8960, 7960]);
    expect([pair.currency, alone.currency]).toEqual([13, 13]);
  });

  it("a team win pays the same as the same answers lose", () => {
    const settings = { ...BANK_SETTINGS, teams: true };
    const extraOf = (names) => ({
      squads: { A: names.slice(0, 2), B: names.slice(2) }
    });
    const shared = (fast, slow) =>
      settled(
        bankLobbyOf(
          "versus-classic",
          settings,
          4,
          sides(fast, fast, slow, slow),
          extraOf
        )
      );
    const won = shared(1, 5);
    const lost = shared(5, 1);
    expect(won.map((s) => s.currency)).toEqual([13, 13, 12, 12]);
    expect(lost.map((s) => s.currency)).toEqual([12, 12, 13, 13]);
    expect(won.map(xpOf)).toEqual(lost.map(xpOf));
  });
});

// The day: 70 XP a match of 10 all-correct questions, the day's first five matches
// at full rate, then 15 % less each match down to a floor of 20 %, and +50 on the day's first
// match. Hand arithmetic, the comparator of the multi-account table — not `matchXp`.
const chosenDay = (matches) => {
  let xp = 0;
  for (let match = 1; match <= matches; match++) {
    const rate = match <= 5 ? 1 : Math.max(0.2, 0.85 ** (match - 5));
    xp += 70 * rate + (match === 1 ? 50 : 0);
  }
  return xp;
};

// One account's day of `matches` all-correct matches, through `matchXp` as the settlement
// drives it: the day's question count advances only with a paying match.
const dayTotal = (matches, prestige = 0) => {
  let questionsToday = 0;
  let xp = 0;
  for (let match = 0; match < matches; match++) {
    const gained = matchXp({
      answered: 10,
      total: 10,
      correct: 10,
      questionsToday,
      prestige
    });
    xp += gained;
    if (gained > 0) questionsToday += 10;
  }
  return xp;
};

describe("one person, several accounts (the multi-account limit)", () => {
  it("pays each account its own day, so m accounts earn m days", () => {
    for (const matches of [10, 50]) {
      expect(dayTotal(matches)).toBeCloseTo(chosenDay(matches), 9);
    }
  });

  it.each([
    [10, 1, 620.66, 1.0],
    [10, 2, 800.0, 1.29],
    [10, 5, 950.0, 1.53],
    [10, 10, 1200.0, 1.93],
    [50, 1, 1208.79, 1.0],
    [50, 2, 1717.58, 1.42],
    [50, 5, 3103.32, 2.57],
    [50, 10, 4000.0, 3.31]
  ])(
    "%i matches over %i accounts earn the table's %s XP, %sx one honest account",
    (matches, accounts, expected, ratio) => {
      const each = dayTotal(matches / accounts);
      const total = accounts * each;
      // The comparator is the same person's total over the same matches: m days.
      expect(each).toBeCloseTo(chosenDay(matches / accounts), 9);
      expect(total).toBeCloseTo(expected, 2);
      expect(total / dayTotal(matches)).toBeCloseTo(ratio, 2);
    }
  );

  // C4: 5 x 70 + 70 x (0.85 + ... + 0.85^9) + 36 x 14 + 50 = 1,208.79.
  // C5: 975 XP climb 6 levels, so level 7 with 233.79 left and 6 x 25 coins.
  it("the best honest day of one account becomes level 7 with 150 coins", () => {
    const xp = dayTotal(50);
    expect(xp).toBeCloseTo(1208.79, 2);
    const { state, rewards } = applyXp(emptyProgress(), xp);
    expect(state.level).toBe(7);
    expect(state.xp).toBeCloseTo(233.79, 2);
    expect(rewards).toEqual({ coins: 150, unlocks: ["level-5"] });
  });
});

describe("what the pay rules may read (standing rule of 2026-12-17)", () => {
  // A proxy records every field a rule reads, so a new difficulty, tally, statistic or prestige
  // read shows up here without reading any source.
  const readsOf = (call) => {
    const reads = new Set();
    const probe = () =>
      new Proxy(
        {},
        {
          get: (_, key) => {
            if (typeof key === "string") reads.add(key);
            // A playable match, so the read reaches every field the rule looks at.
            return key === "answered" || key === "correct" || key === "total"
              ? 1
              : 0;
          }
        }
      );
    try {
      call(probe);
    } catch {
      // A refusal after the reads is fine: the reads were already recorded.
    }
    return reads;
  };

  it("matchXp reads only the counts, the day's position and the prestige", () => {
    // A playable match, so the probe reaches every field the rule reads.
    const allowed = new Set([
      "answered",
      "correct",
      "prestige",
      "questionsToday",
      "total"
    ]);
    const reads = readsOf((probe) => matchXp(probe()));
    expect([...reads].filter((key) => !allowed.has(key))).toEqual([]);
    expect(reads.size).toBeGreaterThan(0);
  });

  it("no coin rule reads prestige", () => {
    // The fields of the objects that turn points into coins, and the declared arity of the
    // number-taking ones.
    expect([...readsOf((probe) => payout("coop", 0, probe()))].sort()).toEqual([
      "score",
      "stayers"
    ]);
    expect(
      [...readsOf((probe) => coinsOwed("quickdraw", probe(), 0))].sort()
    ).toEqual(["coinScore"]);
    expect([
      coinsFor.length,
      payout.length,
      coinsOwed.length,
      crowdPoints.length
    ]).toEqual([1, 3, 3, 2]);
  });
});
