import {
  DataSet,
  RegExpMatcher,
  TextCensor,
  asteriskCensorStrategy,
  englishDataset,
  englishRecommendedTransformers,
  keepStartCensorStrategy
} from "obscenity";

/**
 * Masks profanity the way the server judges it: `backend/utils/textSafety.js` holds the same
 * rules, and both are tested against `test-fixtures/text-safety.json`.
 */

// Built once: building a matcher compiles every pattern of the dataset.
const matcher = new RegExpMatcher({
  ...new DataSet<{ originalWord: string }>()
    .addAll(englishDataset)
    // The dataset's own "cock" pattern matches inside "cockpit".
    .addPhrase((phrase) => phrase.addWhitelistedTerm("cockpit"))
    .build(),
  ...englishRecommendedTransformers
});
const censor = new TextCensor().setStrategy(
  keepStartCensorStrategy(asteriskCensorStrategy())
);

/** What the matcher sees of a word: compatibility forms folded, invisible characters removed. */
const seen = (word: string): string =>
  word.normalize("NFKC").replace(/\p{Default_Ignorable_Code_Point}/gu, "");

interface Piece {
  at: number[];
  text: string;
}

/**
 * The pieces the matcher looks at: each word on its own, so words that only touch across a
 * space ("Pen Island") never join, plus every tail of a run of single letters joined into one
 * word ("f u c k", "u r a s s"). `at` are the indexes of the words a piece covers.
 * shortcut: letters split by punctuation ("f.u.c.k") are not joined, upgrade when players use it.
 * @param words the text split on whitespace as the matcher sees it, words at even indexes
 */
function pieces(words: string[]): Piece[] {
  const found: Piece[] = [];
  let run: number[] = [];
  const flush = () => {
    for (let start = 0; start < run.length - 1; start++) {
      const at = run.slice(start);
      found.push({ at, text: at.map((i) => words[i]).join("") });
    }
    run = [];
  };
  for (let i = 0; i < words.length; i += 2) {
    if (words[i]) found.push({ at: [i], text: words[i] });
    if (/^\p{L}$/u.test(words[i])) run.push(i);
    else flush();
  }
  flush();
  return found;
}

const splitWords = (text: string): [string[], string[]] => {
  // The byte-order mark counts as whitespace in a pattern but is invisible, so it separates nothing.
  const parts = String(text).split(/([^\S\u{FEFF}]+)/u);
  return [parts, parts.map((part, i) => (i % 2 ? part : seen(part)))];
};

/**
 * `text` with the profane words starred out, keeping each word's first letter. A word that is
 * not profane stays exactly as typed, invisible characters included.
 */
export function maskText(text: string): string {
  const [parts, words] = splitWords(text);
  for (const { at, text: piece } of pieces(words)) {
    const masked = censor.applyTo(piece, matcher.getAllMatches(piece));
    if (masked === piece) continue;
    // A run holds one letter per word, so letter i of the masked run belongs to word i.
    if (at.length === 1) parts[at[0]] = masked;
    else
      at.forEach((index, i) => {
        if (masked[i] !== piece[i]) parts[index] = masked[i];
      });
  }
  return parts.join("");
}

/** Whether `text` holds any profanity. */
export const hasProfanity = (text: string): boolean =>
  pieces(splitWords(text)[1]).some((piece) => matcher.hasMatch(piece.text));
