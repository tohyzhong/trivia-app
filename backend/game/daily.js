// @ts-check
import DailyAttempt from "../models/DailyAttempt.js";
import DailyPuzzle, { dayOf, withdrawPuzzles } from "../models/DailyPuzzle.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Picture from "../models/Picture.js";
import Profile from "../models/Profile.js";
import { buildStages } from "../utils/dailyStages.js";
import { PICTURE_PATH, hashOf } from "../utils/picturePath.js";
import { PLAYABLE } from "./questionBank.js";
import { answerKey } from "./rules.js";
import { shuffle } from "./shuffle.js";
import { isDuplicateKey } from "../utils/http.js";

/**
 * The daily puzzle: which question a day gets, how days are counted, what a finished puzzle shares
 * and the record an account keeps. A date is always the "YYYY-MM-DD" text of a UTC day.
 */

export { dayOf };

const RECENT_DAYS = 180;
const DAY_MS = 86_400_000;

/** The day of puzzle #1; the boot check refuses a value that is not a date. */
export const firstDay = () => process.env.DAILY_EPOCH || "2027-01-01";

/**
 * @param {string} from
 * @param {string} to
 */
export const daysBetween = (from, to) =>
  (Date.parse(to) - Date.parse(from)) / DAY_MS;

// What two answers share when the judge takes one for the other.
const keyOf = (/** @type {{ correctOption?: unknown }} */ question) =>
  answerKey(String(question.correctOption));

/**
 * The first candidate, in the order given, whose answer was last a puzzle's at least 180 days
 * before; when all were used sooner, the one whose answer was used longest ago, so the pool never
 * runs dry.
 * @template {{ correctOption?: unknown }} T
 * @param {T[]} candidates
 * @param {Map<string, string>} lastUsedByAnswer the last day each answer key was the puzzle's
 * @param {string} date the day being picked for
 * @returns {T | null} null for an empty pool
 */
export function pickQuestion(candidates, lastUsedByAnswer, date) {
  const usedOn = (/** @type {T} */ candidate) =>
    lastUsedByAnswer.get(keyOf(candidate));
  const fresh = candidates.find((candidate) => {
    const day = usedOn(candidate);
    return !day || daysBetween(day, date) >= RECENT_DAYS;
  });
  if (fresh) return fresh;
  // Every candidate has a day here, and days compare as text.
  const byAge = [...candidates].sort((a, b) =>
    String(usedOn(a)).localeCompare(String(usedOn(b)))
  );
  return byAge[0] ?? null;
}

/**
 * @param {string} date
 * @param {string} epoch the day of puzzle #1
 */
export const puzzleNumber = (date, epoch) => daysBetween(epoch, date) + 1;

/**
 * The spoiler-free result of a finished puzzle: a red square for each wrong guess and a green one
 * for the winning guess.
 * @param {number} number
 * @param {{ status: string, guesses: unknown[] }} attempt won or lost
 */
export function shareText(number, { status, guesses }) {
  const won = status === "won";
  const wrong = "🟥".repeat(guesses.length - (won ? 1 : 0));
  const score = won ? guesses.length : "X";
  return `Rizz Daily #${number} ${score}/6\n${wrong}${won ? "🟩" : ""}`;
}

/**
 * @param {string} date
 * @param {number} days
 */
const shiftDay = (date, days) => dayOf(Date.parse(date) + days * DAY_MS);

/** @param {string} text */
export function isCalendarDate(text) {
  // "2026-02-30" parses as 2 March, so the day has to come back as it was written.
  const time = Date.parse(text);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(text) &&
    !Number.isNaN(time) &&
    dayOf(time) === text
  );
}

/**
 * How many of the six pictures a player may see: one more than their wrong guesses, but never the
 * whole picture before the puzzle is finished.
 * @param {{ status: string, guesses: unknown[] }} attempt
 */
export const highestStage = ({ status, guesses }) =>
  status === "playing" ? Math.min(guesses.length + 1, 5) : 6;

const WITHOUT_STAGES = { stages: 0 };
// The builds under way, by day, so that callers that ask at once share one.
const building = new Map();

// The questions a puzzle may be made of: playable, with an uploaded picture that is stored.
async function pictureQuestions() {
  const stored = new Set(await Picture.distinct("_id", { forQuestion: true }));
  const pool = await KnowledgeQuestion.find(
    { ...PLAYABLE, question: PICTURE_PATH },
    "question correctOption"
  ).lean();
  return pool.filter((q) => stored.has(String(hashOf(q.question))));
}

/** Logs whether the pool is large enough for no answer to come back within the reuse window. */
export async function logPoolSize() {
  const answers = new Set((await pictureQuestions()).map(keyOf)).size;
  console.info(
    `Daily puzzle pool: ${answers} distinct answers; ${RECENT_DAYS} are needed for none to repeat within ${RECENT_DAYS} days.`
  );
}

// The last day each answer was a puzzle's.
async function lastUsedByAnswer() {
  const used = await DailyPuzzle.aggregate([
    { $group: { _id: "$questionId", last: { $max: "$date" } } },
    // Oldest first, so that the newest use of an answer is the one the map keeps.
    { $sort: { last: 1 } }
  ]);
  const questions = await KnowledgeQuestion.find(
    { _id: { $in: used.map(({ _id }) => _id) } },
    "correctOption"
  ).lean();
  const answerOf = new Map(questions.map((q) => [String(q._id), keyOf(q)]));
  // A puzzle whose question is deleted has no answer left to count.
  return new Map(
    used
      .filter(({ _id }) => answerOf.has(String(_id)))
      .map(({ _id, last }) => [String(answerOf.get(String(_id))), last])
  );
}

/** @param {string} date */
async function chooseQuestion(date) {
  const lastUsed = await lastUsedByAnswer();
  // Shuffled, so that the pick among the fresh answers cannot be foretold.
  const picked = pickQuestion(
    shuffle(await pictureQuestions()),
    lastUsed,
    date
  );
  const used = picked && lastUsed.get(keyOf(picked));
  if (used && daysBetween(used, date) < RECENT_DAYS)
    console.warn(
      `Daily puzzle: every answer in the pool was used in the last ${RECENT_DAYS} days, so one is repeated.`
    );
  return picked;
}

// The puzzle of today or tomorrow as stored, or else built and stored now.
async function storedOrBuilt(/** @type {string} */ date) {
  const today = dayOf(Date.now());
  const open = date === today || date === shiftDay(today, 1);
  if (!open || date < firstDay()) return null;
  const made = await DailyPuzzle.findOne({ date }, WITHOUT_STAGES).lean();
  // A record is never built over: its day may have attempts, which another puzzle would take
  // over. Taking a question down deletes only the records of days that have not begun.
  if (made) return made;
  const question = await chooseQuestion(date);
  if (!question) return null;
  const picture = await Picture.findById(hashOf(question.question));
  const stages = await buildStages(/** @type {any} */ (picture).bytes);
  // Two instances may reach this together: the server retries the upsert that loses on the unique
  // date, so both read the one puzzle. On a new database that index has to be built first.
  await DailyPuzzle.init();
  // An upsert that answers the document as it is afterwards always has one.
  let stored;
  try {
    stored = /** @type {any} */ (
      await DailyPuzzle.findOneAndUpdate(
        { date },
        {
          $setOnInsert: {
            questionId: question._id,
            picture: question.question,
            stages
          }
        },
        { upsert: true, returnDocument: "after", projection: WITHOUT_STAGES }
      ).lean()
    );
  } catch (error) {
    if (!isDuplicateKey(/** @type {{ code?: number }} */ (error))) throw error;
    stored = await DailyPuzzle.findOne({ date }, WITHOUT_STAGES).lean();
    // The winner could have been withdrawn before this read.
    if (!stored) throw error;
  }
  // A question taken down during the build left its removal no record to take.
  if (await questionOf(stored)) return stored;
  await withdrawPuzzles({ _id: stored._id });
  return null;
}

/**
 * The puzzle of today or tomorrow, made now when there is none yet; null for any other day, so a
 * past day is never filled in later, for a day before the first puzzle, for an empty pool and for
 * a question taken down while it was built.
 * @param {string} date
 */
export function ensurePuzzle(date) {
  const build =
    building.get(date) ??
    storedOrBuilt(date).finally(() => building.delete(date));
  building.set(date, build);
  return build;
}

/**
 * The question of a puzzle while it may still be shown: playable, and still with the picture the
 * stages were made from. Otherwise the puzzle is withdrawn.
 * @param {{ questionId: unknown, picture: string }} puzzle
 */
export const questionOf = ({ questionId, picture }) =>
  KnowledgeQuestion.findOne({
    _id: questionId,
    question: picture,
    ...PLAYABLE
  }).lean();

/**
 * The days from `from` up to but not including `before` whose puzzle may still be shown, newest
 * first and at most `limit`.
 * @param {string} from
 * @param {string} before
 * @param {number} limit
 */
export async function shownDays(from, before, limit) {
  const days = [];
  let upTo = before;
  // A page of stored days at a time, until enough of them may be shown or none is left.
  while (days.length < limit) {
    const page = await DailyPuzzle.find(
      { date: { $gte: from, $lt: upTo } },
      "date questionId picture"
    )
      .sort({ date: -1 })
      .limit(limit)
      .lean();
    if (page.length === 0) break;
    const playable = await KnowledgeQuestion.find(
      { _id: { $in: page.map((p) => p.questionId) }, ...PLAYABLE },
      "question"
    ).lean();
    const pictureOf = new Map(playable.map((q) => [String(q._id), q.question]));
    const shown = page.filter(
      (p) => pictureOf.get(String(p.questionId)) === p.picture
    );
    days.push(...shown.map((p) => p.date));
    upTo = page[page.length - 1].date;
  }
  return days.slice(0, limit);
}

/**
 * An account's record as a reply shows it: the streak reads 0 once a day was missed.
 * @param {string} username
 * @param {string} today
 */
export async function dailyRecord(username, today) {
  const profile = await Profile.findOne({ username }, "daily").lean();
  const {
    streak = 0,
    best = 0,
    lastWonDate,
    played = 0,
    won = 0,
    dist
  } = profile?.daily ?? {};
  return {
    streak: (lastWonDate ?? "") >= shiftDay(today, -1) ? streak : 0,
    best,
    played,
    won,
    dist: dist ?? [0, 0, 0, 0, 0, 0]
  };
}

// `dist` with one more win under `guesses`, as a pipeline expression.
const winsBy = (/** @type {number} */ guesses) => ({
  $map: {
    input: { $range: [0, 6] },
    as: "i",
    in: {
      $add: [
        { $ifNull: [{ $arrayElemAt: ["$daily.dist", "$$i"] }, 0] },
        { $cond: [{ $eq: ["$$i", guesses - 1] }, 1, 0] }
      ]
    }
  }
});

/**
 * Counts a finished puzzle on the account's record. A day already counted is left as it is, so
 * this may run again for the same puzzle.
 * @param {{ user: string, date: string, status: string, guesses: unknown[] }} attempt won or lost
 */
function recordDay({ user: username, date, status, guesses }) {
  const won = status === "won";
  const plusOne = (/** @type {string} */ field) => ({
    $add: [{ $ifNull: [`$daily.${field}`, 0] }, 1]
  });
  const streak = {
    $cond: [
      { $eq: ["$daily.lastWonDate", shiftDay(date, -1)] },
      plusOne("streak"),
      1
    ]
  };
  return Profile.updateOne(
    { username, "daily.lastPlayedDate": { $not: { $gte: date } } },
    [
      {
        $set: {
          "daily.lastPlayedDate": date,
          "daily.played": plusOne("played"),
          "daily.streak": won ? streak : 0,
          ...(won && {
            "daily.lastWonDate": date,
            "daily.won": plusOne("won"),
            "daily.dist": winsBy(guesses.length)
          })
        }
      },
      {
        $set: {
          "daily.best": {
            $max: [{ $ifNull: ["$daily.best", 0] }, "$daily.streak"]
          }
        }
      }
    ],
    { updatePipeline: true }
  );
}

/**
 * Counts, oldest first, the finished puzzles still waiting for their account's record: the one just
 * finished, and any whose count was lost when the server stopped between the two writes.
 * @param {{ user?: string }} [only] one account's, or everybody's
 */
export async function countFinishedDays(only) {
  const waiting = await DailyAttempt.find(
    { ...only, uncounted: true },
    "user date status guesses"
  )
    .sort({ date: 1 })
    .lean();
  for (const attempt of waiting) {
    await recordDay(/** @type {any} */ (attempt));
    await DailyAttempt.updateOne(
      { _id: attempt._id },
      { $unset: { uncounted: 1 } }
    );
  }
}
