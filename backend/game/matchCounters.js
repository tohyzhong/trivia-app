// @ts-check
import { isPathSafe } from "../utils/validate.js";

/** One player's line of the finished match, as the players are shown it.
 * @typedef {object} MatchResult
 * @property {number} score
 * @property {{ correct: number, played: number }} accuracy
 * @property {number} bestStreak The most questions answered right in a row.
 * @property {number} coins
 * @property {number} [place] sent where points alone do not decide the places
 * @property {("right" | "wrong" | "none")[]} rounds One mark per question, in order.
 */

/** The leaderboard counters one player's finished match adds, by dotted path. Pure.
 * @typedef {object} Shape
 * @property {string} mode solo, coop or versus
 * @property {string} format classic or knowledge
 * @property {boolean} community whether the match is scored under the Community bucket
 */

/**
 * @param {Record<string, number>} counters
 * @param {string} path
 * @param {number} amount
 */
const add = (counters, path, amount) => {
  counters[path] = (counters[path] ?? 0) + amount;
};

const MARKS = { correct: "right", wrong: "wrong" };

/**
 * @param {Record<string, string>} answerHistory
 * @param {number} played
 * @param {{ correct: number, points: number, coins: number, place?: number }} earned
 * @returns {MatchResult}
 */
export function matchResult(answerHistory, played, earned) {
  const { correct, points, coins, place } = earned;
  const rounds = Array.from(
    { length: played },
    (_, i) =>
      /** @type {MatchResult["rounds"][number]} */ (
        MARKS[/** @type {keyof typeof MARKS} */ (answerHistory[i + 1])] ??
          "none"
      )
  );
  let run = 0;
  const bestStreak = Math.max(
    0,
    ...rounds.map((mark) => (run = mark === "right" ? run + 1 : 0))
  );
  return {
    score: points,
    accuracy: { correct, played },
    bestStreak,
    coins,
    ...(place && { place }),
    rounds
  };
}

// The buckets a question feeds: its own category and the overall bucket (classic), the overall
// bucket alone (knowledge). A community question feeds Community alone.
/**
 * @param {Shape} shape
 * @param {string | undefined} category
 */
function bucketsFor({ format, community }, category) {
  if (format === "knowledge") return [community ? "Community" : "overall"];
  return category === "Community" ? ["Community"] : [category, "overall"];
}

/**
 * Answer counters per bucket, for the player's mode and for all modes, plus the per-category
 * tally the match history shows.
 * @param {Shape} shape
 * @param {string[]} categories
 * @param {number} numQuestions
 * @param {Record<string, string>} answerHistory
 */
export function answerCounters(shape, categories, numQuestions, answerHistory) {
  /** @type {Record<string, number>} */
  const inc = Object.create(null);
  /** @type {Record<string, { correct: number, total: number }>} */
  const shown = Object.create(null);
  const scopes = [
    `leaderboardStats.${shape.format}.${shape.mode}`,
    `leaderboardStats.${shape.format}.overall`
  ];
  for (let i = 0; i < numQuestions; i++) {
    const category = categories[i];
    const correct = answerHistory[i + 1] === "correct" ? 1 : 0;
    const label =
      shape.format === "classic"
        ? category
        : shape.community
          ? "Community"
          : "Overall";
    // The history stores the label as a field name, which cannot hold a NUL byte.
    if (!String(label).includes("\u0000")) {
      const entry = (shown[label] ??= { correct: 0, total: 0 });
      entry.total += 1;
      entry.correct += correct;
    }
    // A category that cannot be a field name has no bucket of its own; it still counts toward the overall one.
    for (const bucket of bucketsFor(shape, category).filter(isPathSafe)) {
      for (const scope of scopes) {
        add(inc, `${scope}.${bucket}.total`, 1);
        add(inc, `${scope}.${bucket}.correct`, correct);
      }
    }
  }
  return { inc, shown, scopes };
}

/**
 * The score, matches and wins a player adds under the bucket the match is scored in.
 * @param {Record<string, number>} inc
 * @param {string[]} scopes
 * @param {{ bucket: string, points: number, ranked: boolean, versus: boolean, won: boolean }} result
 * `ranked` is false where the rule's scores are not comparable with the board's
 */
export function addScoreCounters(inc, scopes, result) {
  const { bucket, points, ranked, versus, won } = result;
  for (const scope of scopes) {
    if (ranked) inc[`${scope}.${bucket}.score`] = points;
    inc[`${scope}.${bucket}.totalMatches`] = versus ? 1 : 0;
    inc[`${scope}.${bucket}.wonMatches`] = versus && won ? 1 : 0;
  }
}
