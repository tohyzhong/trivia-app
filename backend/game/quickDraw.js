// @ts-check

import { formatOf, markOf, scoredElapsedMs } from "./rules.js";
import { rulesetOf } from "./rulesets.js";

/**
 * The Quick Draw scoring: a correct answer is worth 300, plus up to 500 for speed, counted from
 * the end of a reading window, plus up to 200 for beating the other correct players. The rank
 * part counts for the ranking only and pays no coins, so a second account beside a player earns
 * nothing from being slower. Pure functions of their arguments.
 */

/** Coins are paid on the coin points divided by this, which keeps them at the Points rate. */
export const QUICKDRAW_COIN_DIVISOR = 6;

const BASE_POINTS = 300;
const SPEED_POINTS = 500;
const RANK_POINTS = 200;
const PICTURE_WINDOW_MS = 2000;
const MIN_WINDOW_MS = 2000;
const MAX_WINDOW_MS = 5000;
const WORDS_PER_SECOND_OF_WINDOW = 15;
// The least time left for speed points, so a window as long as the limit divides by something.
const MIN_SPAN_MS = 1000;

/**
 * How long a question may be read before speed counts: longer for a longer question text. A
 * knowledge question is a picture.
 * @param {{ question: string }} question
 * @param {string} format classic or knowledge
 */
export function readingWindowMs({ question }, format) {
  if (format === "knowledge") return PICTURE_WINDOW_MS;
  const words = question.split(/\s+/).filter(Boolean).length;
  return Math.min(
    MAX_WINDOW_MS,
    MIN_WINDOW_MS + 1000 * Math.floor(words / WORDS_PER_SECOND_OF_WINDOW)
  );
}

/**
 * The points of one round's correct answers, by username; anyone not in the result scored
 * nothing. An answer with no usable time scores nothing and beats no one.
 * @param {Record<string, number>} correct the milliseconds each correct answer is scored on
 * @param {number} limitMs
 * @param {number} windowMs the reading window
 * @returns {Record<string, { coinPoints: number, points: number }>}
 */
export function quickDrawScores(correct, limitMs, windowMs) {
  const timed = Object.entries(correct).filter(([, ms]) => Number.isFinite(ms));
  const span = Math.max(limitMs - windowMs, MIN_SPAN_MS);
  return Object.fromEntries(
    timed.map(([username, elapsed]) => {
      const late = Math.min(1, Math.max(0, elapsed - windowMs) / span);
      const coinPoints =
        BASE_POINTS + Math.round(SPEED_POINTS * (1 - late) ** 2);
      // Tied players share the places they cover, so each takes their average.
      const faster = timed.filter(([, ms]) => ms < elapsed).length;
      const tied = timed.filter(([, ms]) => ms === elapsed).length;
      const place = faster + (tied + 1) / 2;
      const rankPoints =
        timed.length === 1
          ? 0
          : Math.round(
              (RANK_POINTS * (timed.length - place)) / (timed.length - 1)
            );
      return [username, { coinPoints, points: coinPoints + rankPoints }];
    })
  );
}

/**
 * What a Quick Draw round that opens with `question` adds to the game state; nothing for a lobby
 * that scores otherwise. A question that is gone clears the window of the round before, and the
 * round still opens.
 * @param {{ gameType: string, gameSettings: { ruleset?: string } }} lobby
 * @param {{ question: string } | null} question
 */
export const readingFields = (lobby, question) =>
  rulesetOf(lobby) === "quickdraw"
    ? {
        "gameState.readingMs":
          question && readingWindowMs(question, formatOf(lobby.gameType))
      }
    : {};

/**
 * A solo or versus round's Quick Draw scores: what replaces each player's Points score, with the
 * running coin points beside the shown score. There is no streak bonus.
 * @param {Record<string, import("./rules.js").PlayerState & { coinScore?: number }>} players
 * @param {Record<string, import("./rules.js").StoredAnswer>} answers by username
 * @param {import("./rules.js").Question} question
 * @param {import("./rules.js").Round & { windowMs: number }} round
 */
export function quickDrawRound(players, answers, question, round) {
  const correct = Object.fromEntries(
    Object.entries(players).flatMap(([name, state]) => {
      const { option, at } = Object.hasOwn(answers, name) ? answers[name] : {};
      return markOf(round.format, option, question, round.accepted) ===
        "correct"
        ? [[name, scoredElapsedMs(at, round, (state.extraMs ?? 0) > 0)]]
        : [];
    })
  );
  const scored = quickDrawScores(correct, round.limitMs, round.windowMs);
  return Object.fromEntries(
    Object.entries(players).map(([name, state]) => {
      const { points = 0, coinPoints = 0 } = scored[name] ?? {};
      return [
        name,
        {
          score: (state.score ?? 0) + points,
          coinScore: (state.coinScore ?? 0) + coinPoints,
          correctScore: points,
          streakBonus: 0
        }
      ];
    })
  );
}
