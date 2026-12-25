import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stopClock } from "../game/clock.js";
import { publicGameState } from "../game/publicState.js";
import {
  QUICKDRAW_COIN_DIVISOR,
  quickDrawRound,
  quickDrawScores,
  readingFields,
  readingWindowMs
} from "../game/quickDraw.js";
import { coinsFor } from "../game/rules.js";
import { balanceOf } from "../game/wallet.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { give, setTime, use } from "./helpers/powerups.js";

const words = (count) => ({ question: Array(count).fill("word").join(" \n ") });

describe("the reading window", () => {
  it.each([
    [14, 2000],
    [15, 3000],
    [45, 5000],
    [60, 5000]
  ])("of a %i-word classic question is %i ms", (count, ms) => {
    expect(readingWindowMs(words(count), "classic")).toBe(ms);
  });

  it("is cleared for a question that is no longer there", () => {
    const lobby = {
      gameType: "versus-classic",
      gameSettings: { ruleset: "quickdraw" }
    };

    expect(readingFields(lobby, null)).toEqual({
      "gameState.readingMs": null
    });
  });

  it("of a picture question is 2000 ms", () => {
    expect(readingWindowMs(words(60), "knowledge")).toBe(2000);
  });
});

describe("Quick Draw points", () => {
  it("add a speed part to 300 and a rank part that pays no coins", () => {
    expect(quickDrawScores({ c: 15000, a: 3000, b: 6000 }, 30000, 0)).toEqual({
      a: { coinPoints: 705, points: 905 },
      b: { coinPoints: 620, points: 720 },
      c: { coinPoints: 425, points: 425 }
    });
  });

  it.each([
    [1500, 800],
    [12000, 507],
    [30000, 300]
  ])(
    "count the time from the end of the window (%i ms)",
    (elapsed, coinPoints) => {
      expect(quickDrawScores({ a: elapsed }, 30000, 2000)).toEqual({
        a: { coinPoints, points: coinPoints }
      });
    }
  );

  it.each([
    [1000, 800],
    [5000, 800],
    [5400, 480],
    [5500, 425]
  ])(
    "take one second as the time left when the window is the whole limit (%i ms)",
    (elapsed, coinPoints) => {
      expect(quickDrawScores({ a: elapsed }, 5000, 5000).a.coinPoints).toBe(
        coinPoints
      );
    }
  );

  it("give tied players the average of the places they cover", () => {
    const scored = quickDrawScores({ a: 3000, b: 3000, c: 6000 }, 30000, 0);

    expect(scored.a.points - scored.a.coinPoints).toBe(150);
    expect(scored.b.points - scored.b.coinPoints).toBe(150);
    expect(scored.c.points - scored.c.coinPoints).toBe(0);
  });

  it("leave out an answer with no usable time, also from the ranking", () => {
    expect(quickDrawScores({ a: NaN, b: 3000 }, 30000, 0)).toEqual({
      b: { coinPoints: 705, points: 705 }
    });
  });

  it("pay a player the same coin points whoever else answered, so a second account earns nothing", () => {
    const alone = quickDrawScores({ a: 6000 }, 30000, 2000).a.coinPoints;

    for (const other of [1000, 6000, 29000]) {
      const pair = quickDrawScores({ a: 6000, b: other }, 30000, 2000);
      expect(pair.a.coinPoints).toBe(alone);
    }
  });

  it("are always finite whole numbers within their bounds", () => {
    const round = fc
      .record({
        limit: fc.integer({ min: 5, max: 60 }),
        window: fc.integer({ min: 2, max: 5 })
      })
      .chain(({ limit, window }) =>
        fc.record({
          limit: fc.constant(limit * 1000),
          window: fc.constant(window * 1000),
          elapsed: fc.array(fc.integer({ min: 0, max: limit * 1000 + 500 }), {
            minLength: 1,
            maxLength: 10
          })
        })
      );

    fc.assert(
      fc.property(round, ({ limit, window, elapsed }) => {
        const scored = quickDrawScores(
          Object.fromEntries(elapsed.map((ms, i) => [`p${i}`, ms])),
          limit,
          window
        );
        for (const { coinPoints, points } of Object.values(scored)) {
          expect(Number.isInteger(coinPoints)).toBe(true);
          expect(coinPoints).toBeGreaterThanOrEqual(300);
          expect(coinPoints).toBeLessThanOrEqual(800);
          expect(Number.isInteger(points - coinPoints)).toBe(true);
          expect(points - coinPoints).toBeGreaterThanOrEqual(0);
          expect(points - coinPoints).toBeLessThanOrEqual(200);
          const coins = coinsFor(coinPoints / QUICKDRAW_COIN_DIVISOR);
          expect(Number.isInteger(coins)).toBe(true);
        }
      })
    );
  });
});

describe("a Quick Draw round", () => {
  it("adds nothing for a wrong or a missing answer", () => {
    const openedAt = new Date(0);
    const scored = quickDrawRound(
      { wrong: { score: 500, coinScore: 400 }, silent: {} },
      { wrong: { option: 2, at: new Date(1000) } },
      { correctOption: 1 },
      {
        format: "classic",
        number: 1,
        openedAt,
        limitMs: 30000,
        windowMs: 2000
      }
    );

    expect(scored.wrong).toMatchObject({ score: 500, coinScore: 400 });
    expect(scored.silent).toMatchObject({ score: 0, coinScore: 0 });
  });
});

describe("a Quick Draw match", () => {
  afterEach(() => {
    stopClock();
    vi.useRealTimers();
  });

  // Three versus players on a 30 s clock, faked from the moment round 1 opens. The seeded
  // question has two words, so its reading window is 2 s.
  async function started(before) {
    const lobby = await createLobby({
      members: 3,
      settings: { timePerQuestion: 30, ruleset: "quickdraw" }
    });
    await before?.(lobby);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date());
    await lobby.start();
    const { lastUpdate: openedAt } = (await lobby.document()).gameState;
    return { lobby, openedAt };
  }

  const answer = async (lobby, player, openedAt, seconds, right = true) => {
    setTime(openedAt, seconds);
    const correct = await lobby.correctOption();
    await lobby.submit(player, right ? correct : (correct % 4) + 1);
    await lobby.lock(player);
  };

  const stateOf = async (lobby, player) =>
    (await lobby.document()).gameState.playerStates[player.username];

  it("opens each round with its reading window, shown to the players", async () => {
    const { lobby } = await started();

    const stored = await lobby.document();

    expect(stored.gameState.readingMs).toBe(2000);
    expect(publicGameState(stored).readingMs).toBe(2000);
  });

  it("plays a lobby that stores no ruleset as Points", async () => {
    const { lobby, openedAt } = await started((lobby) =>
      Lobby.collection.updateOne(
        { lobbyId: lobby.lobbyId },
        { $unset: { "gameSettings.ruleset": "" } }
      )
    );

    for (const player of lobby.players) {
      await answer(lobby, player, openedAt, 1);
    }

    const state = await stateOf(lobby, lobby.players[0]);
    expect(state.score).toBe(100);
    expect(state.coinScore).toBeUndefined();
    expect((await lobby.document()).gameState.readingMs).toBeUndefined();
  });

  it("scores speed and rank, and keeps the coin points apart", async () => {
    const { lobby, openedAt } = await started();
    const [first, second, third] = lobby.players;

    await answer(lobby, first, openedAt, 3);
    await answer(lobby, second, openedAt, 6);
    await answer(lobby, third, openedAt, 15, false);

    expect(await stateOf(lobby, first)).toMatchObject({
      score: 965,
      coinScore: 765,
      correctScore: 965,
      streakBonus: 0,
      answerHistory: { 1: "correct" }
    });
    expect(await stateOf(lobby, second)).toMatchObject({
      score: 667,
      coinScore: 667,
      answerHistory: { 1: "correct" }
    });
    expect(await stateOf(lobby, third)).toMatchObject({
      score: 0,
      coinScore: 0,
      answerHistory: { 1: "wrong" }
    });
  });

  it("opens the next round with a window and adds its points to the totals", async () => {
    const { lobby, openedAt } = await started();
    const [first, second, third] = lobby.players;
    for (const player of lobby.players) {
      await answer(lobby, player, openedAt, 1);
    }
    for (const player of lobby.players) await lobby.advance(player);
    const { round, readingMs, lastUpdate } = (await lobby.document()).gameState;

    for (const player of [first, second, third]) {
      await answer(lobby, player, lastUpdate, 1);
    }

    expect([round, readingMs]).toEqual([2, 2000]);
    expect(await stateOf(lobby, first)).toMatchObject({ coinScore: 1600 });
  });

  it("shows no earlier window in a round whose question is gone", async () => {
    const { lobby, openedAt } = await started();
    const { questionIds } = (await lobby.document()).gameState;
    await ClassicQuestion.deleteOne({ _id: questionIds[1] });

    for (const player of lobby.players) {
      await answer(lobby, player, openedAt, 1);
    }
    for (const player of lobby.players) await lobby.advance(player);

    const stored = await lobby.document();
    expect(stored.gameState.round).toBe(2);
    expect(publicGameState(stored).readingMs).toBeNull();
  });

  it("gives Add Time no speed points", async () => {
    const { lobby, openedAt } = await started();
    const [late, ...others] = lobby.players;
    await give(late, { addTimes: 1 });
    setTime(openedAt, 1);
    await use(lobby, late, "Add Time");
    for (const player of others) await answer(lobby, player, openedAt, 30);

    await answer(lobby, late, openedAt, 33);

    expect(await stateOf(lobby, late)).toMatchObject({ coinScore: 300 });
  });

  it("ends by paying coins on the coin points and no leaderboard score", async () => {
    const { lobby } = await started();
    const [first] = lobby.players;
    const profile = () => Profile.findOne({ username: first.username }).lean();
    const before = balanceOf(await profile());

    for (let round = 1; round <= 3; round++) {
      const { lastUpdate } = (await lobby.document()).gameState;
      for (const player of lobby.players) {
        await answer(lobby, player, lastUpdate, 1);
      }
      for (const player of lobby.players) await lobby.advance(player);
    }

    // Three tied answers take the middle place each round, so 900 points and 800 coin points.
    const { gameState } = await lobby.document();
    expect(gameState.readingMs).toBeUndefined();
    expect(gameState.lastMatch[first.username]).toMatchObject({
      score: 2700,
      coins: 4
    });
    const after = await profile();
    // Score coins alone: the match XP stays under a first level-up, which would add coins.
    expect(balanceOf(after) - before).toBe(4);
    const { overall } = after.leaderboardStats.classic.versus;
    expect(overall).toEqual({
      total: 3,
      correct: 3,
      totalMatches: 1,
      wonMatches: 1
    });
    expect(after.matchHistory.at(-1).playerScoreSummary).toMatchObject({
      [first.username]: { correct: 3, score: 2700 }
    });
  });
});
