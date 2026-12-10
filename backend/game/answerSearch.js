import AnswerName from "../models/AnswerName.js";
import { normalizeAnswer } from "./rules.js";

const MAX_NAMES = 8;
// shortcut: ranking by count only sees the first candidates of each range in name order. For a
// short prefix on a large corpus the range holds far more names than that, so the most-used name
// can be missed; move to a search index (Atlas Search) when that shows.
const CANDIDATES = 40;

// The last code point: after every string that starts with a given prefix, in the database's
// UTF-8 byte order, including characters outside the Basic Multilingual Plane.
const PAST_ANY_NAME = String.fromCodePoint(0x10ffff);

// On the array field both bounds must hold for one and the same word: without $elemMatch a name
// matches when one word is past `text` and another is before the end of the range.
const range = (field, text) => {
  const bounds = { $gte: text, $lt: `${text}${PAST_ANY_NAME}` };
  return {
    [field]: field === "tokens" ? { $elemMatch: bounds } : bounds,
    count: { $gt: 0 }
  };
};

/**
 * One of the two indexed prefix range queries a search runs: `field` is "norm" (a whole name
 * starts with `text`) or "tokens" (a word of a name does).
 * The hinted index scan already returns names in index order; an explicit sort on `tokens` (a
 * multikey index) cannot use the index and would sort every match in memory.
 */
const candidates = (field, text) =>
  AnswerName.find(range(field, text), { _id: 0, name: 1, norm: 1, count: 1 })
    .hint({ [field]: 1 })
    .limit(CANDIDATES);

/**
 * Up to 8 names for what a player typed: the exact name, then names starting with it, then names
 * with a word starting with it, each group by how many questions use the name. Under 2 normalised
 * characters nothing is suggested.
 * @param {string} typed
 * @returns {Promise<string[]>}
 */
export async function suggestAnswerNames(typed) {
  const text = normalizeAnswer(typed);
  if ([...text].length < 2) return [];

  const [starting, inside] = await Promise.all([
    candidates("norm", text).lean(),
    candidates("tokens", text).lean()
  ]);
  const group = (found) => (found.norm === text ? 0 : 1);
  const byCount = (a, b) => b.count - a.count || a.norm.localeCompare(b.norm);
  const ranked = [
    ...starting.sort((a, b) => group(a) - group(b) || byCount(a, b)),
    ...inside.sort(byCount)
  ];
  const seen = new Set();
  return ranked
    .filter(({ norm }) => !seen.has(norm) && seen.add(norm))
    .slice(0, MAX_NAMES)
    .map(({ name }) => name);
}
