import {
  DataSet,
  RegExpMatcher,
  englishDataset,
  englishRecommendedTransformers,
  parseRawPattern
} from "obscenity";

// Slurs and hate terms, each refused only as a whole word. A term that is also an ordinary word
// (a medical term, a surname, an idiom, a verb) is left out: a wrong refusal costs a player more
// than a miss, and the mild-profanity list below still masks it for players who ask for that.
const BLOCKED_WORDS = [
  "abeed",
  "africoon",
  "arabush",
  "boonga",
  "chingchong",
  "faggot",
  "faggots",
  "kike",
  "kikes",
  "nigger",
  "niggers"
];

const matcherFor = (dataset) =>
  new RegExpMatcher({ ...dataset.build(), ...englishRecommendedTransformers });

// The matchers are built once: building one compiles every pattern of the dataset.
const mildMatcher = matcherFor(
  // "cockpit" is matched by the dataset's own "cock" pattern.
  new DataSet()
    .addAll(englishDataset)
    .addPhrase((phrase) => phrase.addWhitelistedTerm("cockpit"))
);
const blockedMatcher = matcherFor(
  new DataSet().addPhrase((phrase) =>
    BLOCKED_WORDS.reduce(
      (built, word) => built.addPattern(parseRawPattern(`|${word}|`)),
      phrase
    )
  )
);

/**
 * The words of `text` as a matcher should see them: compatibility forms folded (full-width
 * letters become plain ones) and invisible characters (zero-width space, joiners, soft hyphen,
 * word joiner, byte-order mark) removed, so they cannot hide a word.
 */
const wordsOf = (text) =>
  String(text)
    .normalize("NFKC")
    .replace(/\p{Default_Ignorable_Code_Point}/gu, "")
    .split(/\s+/)
    .filter(Boolean);

/**
 * What a matcher looks at: each word on its own, so words that only touch across a space
 * ("Pen Island") never join, plus every tail of a run of single letters joined into one word
 * ("f u c k", "u r a s s").
 * shortcut: letters split by punctuation ("f.u.c.k") are not joined, upgrade when players use it.
 */
function pieces(words) {
  const found = [];
  let run = [];
  const flush = () => {
    for (let start = 0; start < run.length - 1; start++)
      found.push(run.slice(start).join(""));
    run = [];
  };
  for (const word of words) {
    found.push(word);
    if (/^\p{L}$/u.test(word)) run.push(word);
    else flush();
  }
  flush();
  return found;
}

const matches = (matcher, text) =>
  pieces(wordsOf(text)).some((piece) => matcher.hasMatch(piece));

/** Whether `text` holds any profanity, mild or not. */
export const hasProfanity = (text) => matches(mildMatcher, text);

/** Whether `text` holds a slur or hate term from the block list. */
export const isBlocked = (text) => matches(blockedMatcher, text);

export const BLOCKED_MESSAGE =
  "That text contains language that is not allowed.";

/** For a zod `.refine`: true when `text` may be stored. */
export const isAllowed = (text) => !isBlocked(text);
