// @ts-check
import { isPossibleMatch } from "./progression.js";
import { QUICKDRAW_COIN_DIVISOR } from "./quickDraw.js";
import { coinsFor } from "./rules.js";

/** @typedef {import("./settlement.js").PlayerState} PlayerState */

/** @typedef {import("./settlement.js").Summary} Summary */

// What one player of a finished match scored and is owed. Pure.

/**
 * @param {Record<string, PlayerState>} playerStates
 * @param {string} username
 * @returns {PlayerState}
 */
export const stateOf = (playerStates, username) =>
  Object.hasOwn(playerStates, username) ? playerStates[username] : {};

/**
 * Every roster player with correct answers and score; one the lobby no longer has a state for
 * scored nothing.
 * @param {string[]} roster
 * @param {Record<string, PlayerState>} playerStates
 * @returns {Summary}
 */
export function summarise(roster, playerStates) {
  /** @type {Summary} */
  const summary = Object.create(null);
  for (const username of roster) {
    const { score = 0, answerHistory = {} } = stateOf(playerStates, username);
    const correct = Object.values(answerHistory).filter(
      (v) => v === "correct"
    ).length;
    summary[username] = { correct, score };
  }
  return summary;
}

/**
 * Coins credited and leaderboard points earned. A co-op team score pays each player still in the
 * game half of it in coins, whatever the team size: a team scores at most twice what one player
 * can, so co-op never pays more than solo. The points stay the per-player share. A player who
 * left earns nothing.
 * @param {string} mode
 * @param {number} score
 * @param {{ score: number, stayers: number } | null} team null for a player who left
 */
export const payout = (mode, score, team) => {
  if (mode !== "coop") return { coins: coinsFor(score), points: score };
  if (team === null) return { coins: 0, points: 0 };
  return {
    coins: coinsFor(team.score / 2),
    points: Math.round(team.score / team.stayers)
  };
};

/**
 * Quick Draw pays coins on the coin points, not on the shown score with its rank part.
 * @param {string} ruleset
 * @param {PlayerState} state
 * @param {number} coins what the score pays in the other rules
 */
export const coinsOwed = (ruleset, { coinScore = 0 }, coins) =>
  ruleset === "quickdraw"
    ? coinsFor(coinScore / QUICKDRAW_COIN_DIVISOR)
    : coins;

/** @typedef {{ answered: number, total: number, correct: number }} XpCounts */

/**
 * What a player's XP is worked out from, null when the match's figures cannot be paid. A skipped
 * round is marked too, so only "correct" and "wrong" count as answered.
 * @param {Record<string, string>} answerHistory
 * @param {number} total
 * @returns {XpCounts | null}
 */
export function xpCounts(answerHistory, total) {
  const marks = Object.values(answerHistory);
  const correct = marks.filter((mark) => mark === "correct").length;
  const answered = correct + marks.filter((mark) => mark === "wrong").length;
  const counts = { answered, total, correct };
  return isPossibleMatch(counts) ? counts : null;
}
