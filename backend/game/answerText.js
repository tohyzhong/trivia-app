// @ts-check

/** When a typed answer is the same answer as another: the words that count, and how they compare. */

/**
 * The words of an answer: case, punctuation and spacing do not matter, and neither do accents
 * on Latin letters. A mark in another script (a Japanese voiced sign, the diaeresis of a
 * Cyrillic letter, an Indic vowel sign) changes the letter, so it is kept.
 * @param {string} text
 */
export const normalizeAnswer = (text) =>
  text
    .normalize("NFKD")
    .replace(/(?<=\p{Script=Latin}\p{M}*)\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

// An answer made only of symbols has no words (decided before compatibility decomposition turns
// a symbol such as a trademark sign into letters), so it is told apart by its trimmed
// characters. Otherwise the key is the words without their spaces, so "dont" and "don't" match.
/** @param {string} text */
export const answerKey = (text) =>
  /[\p{L}\p{N}]/u.test(text)
    ? normalizeAnswer(text).replaceAll(" ", "")
    : text.normalize("NFKC").trim();

/**
 * Whether a typed answer is the canonical one. An empty typed answer never matches, and a
 * canonical answer stored as a number is compared as its text.
 * @param {unknown} typed
 * @param {unknown} canonical
 */
export const answersMatch = (typed, canonical) => {
  const key = Number.isFinite(canonical) ? String(canonical) : canonical;
  return (
    typeof typed === "string" &&
    typeof key === "string" &&
    typed.trim() !== "" &&
    answerKey(typed) === answerKey(key)
  );
};
