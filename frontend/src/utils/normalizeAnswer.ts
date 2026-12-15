/**
 * The words of an answer: case, punctuation and spacing do not matter, and neither do accents
 * on Latin letters. A mark in another script (a Japanese voiced sign, the diaeresis of a
 * Cyrillic letter, an Indic vowel sign) changes the letter, so it is kept.
 *
 * Follows `normalizeAnswer` in `backend/game/rules.js` rule for rule; both are tested against
 * `test-fixtures/answer-normalization.json`.
 */
export const normalizeAnswer = (text: string): string =>
  text
    .normalize("NFKD")
    .replace(/(?<=\p{Script=Latin}\p{M}*)\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
