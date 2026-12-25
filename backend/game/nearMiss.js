// @ts-check
import { isCorrect, normalizeAnswer } from "./rules.js";

const STOP_WORDS = new Set(["the", "and", "with", "meme"]);
const MIN_WORD = 3;
const SHORT_NAME = 8;

/**
 * Optimal string alignment distance: insert, delete, substitute and swap two neighbours each
 * cost 1. Names are short, so the full table is cheap.
 * @param {string} a
 * @param {string} b
 */
function osaDistance(a, b) {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

/** @param {string} norm */
const keyWords = (norm) =>
  new Set(
    norm.split(" ").filter((w) => w.length >= MIN_WORD && !STOP_WORDS.has(w))
  );

/**
 * Whether a wrong typed answer is close to the canonical one: a typo (distance 1 for names of up
 * to 8 characters, 2 above) or the canonical answer with words left out (every typed word is a word
 * of it, and at least one is a key word: 3 or more characters, outside the stop list). A typed
 * word that is not in the canonical answer never counts. Both inputs are `normalizeAnswer`
 * results; an empty one is never a near miss.
 * @param {string} typed
 * @param {string} canonical
 */
export function isNearMiss(typed, canonical) {
  if (!typed || !canonical) return false;
  const limit = canonical.length <= SHORT_NAME ? 1 : 2;
  if (osaDistance(typed, canonical) <= limit) return true;
  // Only left-out words count: any extra typed word, however short, could be text a player chose
  // to write.
  const canonicalWords = new Set(canonical.split(" "));
  return (
    keyWords(typed).size > 0 &&
    typed.split(" ").every((word) => canonicalWords.has(word))
  );
}

/**
 * Whether a typed knowledge answer is wrong but a near miss of the question's answer.
 * @param {string} typed
 * @param {import("./rules.js").Question} question
 */
export const isNearAnswer = (typed, question) =>
  !isCorrect("knowledge", typed, question) &&
  isNearMiss(
    normalizeAnswer(typed),
    normalizeAnswer(String(question.correctOption))
  );
