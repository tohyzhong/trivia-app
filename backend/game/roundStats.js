// @ts-check
import { isCorrect } from "./rules.js";

/**
 * What a closed round adds to its question's play statistics: the players who answered, those the
 * scoring judges right (a knowledge near miss is wrong), and for a classic question how often each
 * option was picked. Co-op counts every player's own answer.
 * @param {(number | string)[]} options the round's answers (`answersOf`)
 * @param {{ correctOption?: number | string | null }} question
 * @param {"classic" | "knowledge"} format the lobby's format, as the scoring reads it
 */
export function roundStats(options, question, format) {
  /** @type {Record<string, number>} */
  const picks = {};
  if (format === "classic") {
    for (const option of options) picks[option] = (picks[option] ?? 0) + 1;
  }
  return {
    answered: options.length,
    correct: options.filter((o) => isCorrect(format, o, question)).length,
    picks
  };
}
