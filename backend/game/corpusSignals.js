// @ts-check
import { isPlayable } from "./questionBank.js";

/**
 * What play says an admin should look at in the question bank. Pure functions of stored documents,
 * with no database and no clock: `now` is an argument. A signal changes nothing by itself.
 */

/** @typedef {"classic" | "knowledge"} Format */
/** @typedef {"difficulty" | "alias" | "answer-key" | "unplayed"} SignalType */
/**
 * @typedef {object} Question a stored question, as a lean read answers it
 * @property {unknown} _id
 * @property {number} difficulty
 * @property {number | string} correctOption
 * @property {{ answered?: number, correct?: number, lastShownAt?: Date, picks?: Record<string, number> }} [stats]
 * @property {string[]} [aliases]
 * @property {number} [reportCount]
 */
/**
 * @typedef {object} Tally a stored wrong typed answer; a row with a `kind` is not one
 * @property {unknown} questionId
 * @property {string} norm
 * @property {string} sample
 * @property {number} count
 * @property {boolean} nearMiss
 * @property {string} [kind]
 */
/**
 * @typedef {object} Finding
 * @property {Question} question
 * @property {number} weight what the signals of one type are listed by, largest first
 * @property {string | number} [value] the part of the key after the type
 * @property {Record<string, number>} [detail] evidence only this type has
 */

export const MIN_ANSWERED = 30;
export const MIN_FORMAT = 25;
export const MIN_ALIAS_COUNT = 3;
const WRONG_NAME_SHARE = 0.4;
export const MARGIN = 2.0;
export const UNPLAYED_DAYS = 180;
const DAY_MS = 24 * 60 * 60 * 1000;
const TOP_ANSWERS = 5;

/** @param {Question} question */
const idOf = (question) => String(question._id);

/** @param {Question} question */
const answeredOf = (question) => question.stats?.answered ?? 0;

/** @param {Question} question */
const correctRateOf = (question) =>
  answeredOf(question)
    ? (question.stats?.correct ?? 0) / answeredOf(question)
    : null;

/**
 * Label matching: with the labels sorted and the questions sorted easiest first, the label a
 * question should have is the one at its own rank.
 * @param {Question[]} questions
 * @returns {Finding[]}
 */
function difficultyFindings(questions) {
  const ranked = questions
    .filter((question) => answeredOf(question) >= MIN_ANSWERED)
    .sort(
      (a, b) =>
        Number(correctRateOf(b)) - Number(correctRateOf(a)) ||
        idOf(a).localeCompare(idOf(b))
    );
  if (ranked.length < MIN_FORMAT) return [];
  const labels = ranked
    .map((question) => question.difficulty)
    .sort((a, b) => a - b);
  return ranked.flatMap((question, i) => {
    const label = question.difficulty;
    const suggested = labels[i];
    const gap = Math.abs(label - suggested);
    if (gap < 2) return [];
    const detail = { label, suggested, rank: i + 1, of: ranked.length };
    return [{ question, weight: gap, value: suggested, detail }];
  });
}

/**
 * Near misses typed often enough to be another spelling of the answer.
 * @param {Question[]} questions
 * @param {(question: Question) => Tally[]} rowsOf
 * @returns {Finding[]}
 */
const aliasFindings = (questions, rowsOf) =>
  questions.flatMap((question) =>
    rowsOf(question)
      .filter(
        ({ nearMiss, count, norm }) =>
          nearMiss &&
          count >= MIN_ALIAS_COUNT &&
          !(question.aliases ?? []).includes(norm)
      )
      .map(({ norm, count }) => ({ question, weight: count, value: norm }))
  );

// Whether the wrong answer leads by more than chance would give.
/**
 * @param {number} wrong
 * @param {number} correct
 */
const wrongBeatsCorrect = (wrong, correct) =>
  wrong + correct > 0 &&
  (wrong - correct) / Math.sqrt(wrong + correct) >= MARGIN;

/**
 * The most picked wrong option against the keyed one.
 * @param {Question} question
 */
function classicCounts(question) {
  const picks = question.stats?.picks ?? {};
  const keyed = String(question.correctOption);
  const others = ["1", "2", "3", "4"].filter((option) => option !== keyed);
  return {
    wrong: Math.max(...others.map((option) => picks[option] ?? 0)),
    correct: picks[keyed] ?? 0
  };
}

/**
 * The most typed wrong name against the answer; a name under the share is noise.
 * @param {Question} question
 * @param {Tally[]} tallies
 */
function knowledgeCounts(question, tallies) {
  const floor = WRONG_NAME_SHARE * answeredOf(question);
  const names = tallies
    .filter(({ nearMiss, count }) => !nearMiss && count >= floor)
    .map(({ count }) => count);
  return {
    wrong: Math.max(0, ...names),
    correct: question.stats?.correct ?? 0
  };
}

/**
 * Questions where players agree on another answer than the stored one.
 * @param {Question[]} questions
 * @param {(question: Question) => Tally[]} rowsOf
 * @param {Format} format
 * @returns {Finding[]}
 */
const answerKeyFindings = (questions, rowsOf, format) =>
  questions
    .filter((question) => answeredOf(question) >= MIN_ANSWERED)
    .flatMap((question) => {
      const { wrong, correct } =
        format === "classic"
          ? classicCounts(question)
          : knowledgeCounts(question, rowsOf(question));
      return wrongBeatsCorrect(wrong, correct)
        ? [{ question, weight: wrong - correct }]
        : [];
    });

// When a match last showed the question, or else when it was stored: an id starts with that second.
/** @param {Question} question */
const lastSeenAt = (question) =>
  question.stats?.lastShownAt?.getTime() ??
  parseInt(idOf(question).slice(0, 8), 16) * 1000;

/**
 * Questions no match has shown for a long time.
 * @param {Question[]} questions
 * @param {Parameters<typeof answerKeyFindings>[1]} _rowsOf
 * @param {Format} _format
 * @param {Date} now
 * @returns {Finding[]}
 */
const unplayedFindings = (questions, _rowsOf, _format, now) =>
  questions.flatMap((question) => {
    const age = now.getTime() - lastSeenAt(question);
    return age > UNPLAYED_DAYS * DAY_MS ? [{ question, weight: age }] : [];
  });

/**
 * @type {Record<SignalType, (questions: Question[], rowsOf: (question: Question) => Tally[], format: Format, now: Date) => Finding[]>}
 */
const FINDERS = {
  difficulty: difficultyFindings,
  alias: aliasFindings,
  "answer-key": answerKeyFindings,
  unplayed: unplayedFindings
};

/**
 * The figures an admin decides on.
 * @param {Question} question
 * @param {Format} format
 * @param {Tally[]} tallies the question's own
 */
function evidenceOf(question, format, tallies) {
  const { lastShownAt, picks } = question.stats ?? {};
  return {
    answered: answeredOf(question),
    correctRate: correctRateOf(question),
    ...(format === "classic" && { picks: picks ?? {} }),
    topAnswers: [...tallies]
      .sort((a, b) => b.count - a.count)
      .slice(0, TOP_ANSWERS)
      .map(({ sample, count, nearMiss }) => ({ sample, count, nearMiss })),
    reports: question.reportCount ?? 0,
    ...(lastShownAt && { lastShownAt })
  };
}

/**
 * The signals of one type among the playable questions of one format, the strongest first.
 * @param {SignalType} type
 * @param {Format} format
 * @param {Question[]} questions
 * @param {Tally[]} tallies
 * @param {Date} now
 */
export function signalsOf(type, format, questions, tallies, now) {
  /** @type {Map<string, Tally[]>} */
  const rows = new Map();
  for (const row of tallies) {
    if (row.kind !== undefined) continue;
    const id = String(row.questionId);
    rows.set(id, [...(rows.get(id) ?? []), row]);
  }
  const rowsOf = (/** @type {Question} */ q) => rows.get(idOf(q)) ?? [];
  return FINDERS[type](questions.filter(isPlayable), rowsOf, format, now)
    .sort(
      (a, b) =>
        b.weight - a.weight || idOf(a.question).localeCompare(idOf(b.question))
    )
    .map(({ question, value, detail }) => ({
      key: value === undefined ? type : `${type}:${value}`,
      type,
      format,
      question,
      evidence: {
        ...evidenceOf(question, format, rowsOf(question)),
        ...detail
      }
    }));
}
