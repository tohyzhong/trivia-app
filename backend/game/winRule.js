// @ts-check
// Whom a versus win is counted against.
import { isPathSafe } from "../utils/validate.js";
import { stateOf } from "./matchAmounts.js";

/** @typedef {import("./settlement.js").PlayerState} PlayerState */

/**
 * Whether a player played a match: a right or wrong answer in at least half of the questions the
 * match ran, at least 2, and the match ran at least 3 questions — as many as the shortest Points
 * match costs colluding accounts. Last Meme Standing ends early by design, so its bar follows the
 * questions the match ran, not the ones it was set to; a rival who left answers only for what
 * they answered.
 * @param {PlayerState} state
 * @param {number} matchRounds the questions the match ran, not the ones it was set to
 */
export const played = ({ answerHistory = {} }, matchRounds) =>
  matchRounds >= 3 &&
  Object.values(answerHistory).filter((v) => v === "correct" || v === "wrong")
    .length >= Math.max(2, Math.ceil(matchRounds / 2));

/**
 * The opponents a placed win can be counted against: those who played. A rival's name is a field
 * of the daily counts; one that cannot be is left out.
 * @param {boolean} isWin
 * @param {string} username
 * @param {string[]} roster
 * @param {Record<string, PlayerState>} playerStates
 * @param {number} numQuestions
 */
export const playedRivals = (
  isWin,
  username,
  roster,
  playerStates,
  numQuestions
) =>
  roster.filter(
    (other) =>
      isWin &&
      other !== username &&
      isPathSafe(other) &&
      played(stateOf(playerStates, other), numQuestions)
  );
