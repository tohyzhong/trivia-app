import AnswerTally, { WRONG_ANSWERS } from "../models/AnswerTally.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import { withdrawPuzzles } from "../models/DailyPuzzle.js";
import CorpusDismissal from "../models/CorpusDismissal.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Lobby, { IN_A_MATCH, heldQuestionIds } from "../models/Lobby.js";
import Prompt from "../models/Prompt.js";
import QuestionReport from "../models/QuestionReport.js";
import TwentyQMeme from "../models/TwentyQMeme.js";
import { audited } from "../utils/audit.js";
import { duePictures, removeUnshown } from "../utils/pictures.js";
import { promptQuestion } from "./crowd.js";
import { memeQuestion } from "./twentyq.js";
export const MODELS = {
  classic: ClassicQuestion,
  knowledge: KnowledgeQuestion
};
/**
 * The one rule for a question a player may be shown: not rejected (`approved: false`) and not
 * retired. Questions stored before moderation have no `approved` field and count as approved.
 */
export const PLAYABLE = { approved: { $ne: false }, retired: { $ne: true } };
/** Whether a stored question is playable; the document form of {@link PLAYABLE}. */
export const isPlayable = (question) =>
  question.approved !== false && question.retired !== true;
/**
 * Matches the stored question only while it still has the answer, and for a classic question the
 * options, that a round was played with: what that round's play says about it then still holds.
 */
export const asPlayed = (type, { _id, correctOption, options }) => ({
  _id,
  correctOption,
  ...(type === "classic" && { options })
});

// This many reports hide a community question until an admin decides.
const REPORTS_TO_HIDE = 3;

// Community mode is the separate bank of player contributions that no moderator has approved yet.
const COMMUNITY = {
  approved: false,
  retired: { $ne: true },
  // `$not`, so that a question without a count matches.
  reportCount: { $not: { $gte: REPORTS_TO_HIDE } },
  // What the screen held or rejected waits for an admin; `$nin` matches an unscreened question.
  // Applied at the draw only: a submission drawn before its verdict stays in that match.
  "screen.verdict": { $nin: ["hold", "reject"] }
};

// A stored prompt that breaks the model's own rules (two answers with one name) is never drawn.
const isSound = (doc) => !new Prompt(doc).validateSync();

// The prompts are kept whole for the match, so a later change never reaches a running one.
async function drawPrompts(count) {
  const promptDocs = [];
  const seen = [];
  let picked;
  do {
    picked = await Prompt.aggregate([
      {
        $match: {
          approved: true,
          retired: { $ne: true },
          _id: { $nin: seen }
        }
      },
      { $sample: { size: count - promptDocs.length } }
    ]);
    seen.push(...picked.map((p) => p._id));
    promptDocs.push(...picked.filter(isSound));
  } while (picked.length && promptDocs.length < count);
  return {
    questionIds: promptDocs.map((p) => p._id),
    question: promptDocs.length ? promptQuestion(promptDocs[0]) : null,
    promptDocs
  };
}

// The memes are kept whole for the match, as the prompts are. A match does not draw the memes the
// lobby's previous match showed while the list can fill it without them.
async function drawMemes(count, except = []) {
  const pick = (not) =>
    TwentyQMeme.aggregate([
      { $match: { approved: true, ...(not.length && { _id: { $nin: not } }) } },
      { $sample: { size: count } }
    ]);
  let promptDocs = await pick(except);
  if (promptDocs.length < count) promptDocs = await pick([]);
  return {
    questionIds: promptDocs.map((m) => m._id),
    question: promptDocs.length ? memeQuestion(promptDocs[0]) : null,
    promptDocs
  };
}
/**
 * Draws `count` distinct questions at random, uniformly, from the questions a match may use. A
 * classic draw takes `categories` (Community alone draws the contributions) and a knowledge draw
 * takes `community`; `difficulty` is the highest allowed. A `prompts` draw takes approved
 * prompts and nothing else into account, and a `memes` draw approved memes likewise, none of the
 * `except` ids while the list can still fill the match without them. A bank draw takes no
 * question whose id is in `exclude`.
 * @param {{type: "classic" | "knowledge" | "prompts" | "memes", count: number, difficulty: number,
 *   categories?: string[], community?: boolean, except?: unknown[], exclude?: unknown[]}} options
 */
export async function draw({
  type,
  count,
  difficulty,
  categories,
  community = false,
  except = [],
  exclude = []
}) {
  if (type === "prompts") return drawPrompts(count);
  if (type === "memes") return drawMemes(count, except);
  return drawFromBank({
    type,
    count,
    difficulty,
    categories,
    community,
    exclude
  });
}
/**
 * Draws from the question bank: the playable questions of the type, in the categories a classic
 * lobby set, under the difficulty, none of them already drawn for this match.
 * @param {{type: "classic" | "knowledge", count: number, difficulty: number,
 *   categories?: string[], community?: boolean, exclude?: unknown[]}} options
 */
async function drawFromBank({
  type,
  count,
  difficulty,
  categories,
  community = false,
  exclude = []
}) {
  // shortcut: a moderator can delete a drawn question before the match start is stored; the start
  // then keeps a deleted id, so close it with a check in the start transition if that shows.
  const isClassic = type === "classic";
  // A classic lobby is in Community mode when Community is its category (settings allow it alone).
  const inCommunityMode = isClassic
    ? categories.includes("Community")
    : community;
  const match = {
    ...(inCommunityMode ? COMMUNITY : PLAYABLE),
    difficulty: { $lte: difficulty },
    _id: { $nin: exclude },
    ...(isClassic && { category: { $in: categories } })
  };
  const picked = await MODELS[type].aggregate([
    { $match: match },
    { $sample: { size: count } }
  ]);
  return {
    questionIds: picked.map((q) => q._id),
    ...(isClassic && { questionCategories: picked.map((q) => q.category) }),
    question: picked[0] ?? null
  };
}
/** The reply when a removal retired its question and could not finish. */
export const UNFINISHED_REMOVAL =
  "The question is hidden. Its picture is removed shortly.";
/**
 * Forgets what play and admins noted about the questions `ids`: their wrong answers and their
 * dismissed signals. For questions that are deleted, or that now ask for something else.
 */
export async function dropCorpusRows(ids, session) {
  const rows = { questionId: { $in: ids } };
  await AnswerTally.deleteMany({ ...rows, ...WRONG_ANSWERS }, { session });
  await CorpusDismissal.deleteMany(rows, { session });
}
/**
 * Takes a question out of the bank: it is retired at once, so no new match draws it, and deleted
 * when no match uses it (otherwise the purge deletes it when the match is gone). `filter` says
 * which question may be taken; answers the document as it was, or null when none matched. An
 * uploaded picture that nothing else shows is removed with it and answered as `takenDown`, unless a
 * match holds the question: then the purge removes it. Its reports go too. The
 * audit row `entry` of the request `req` commits with both: a row that cannot be written undoes
 * them and throws, and the queries after it cannot lose the row. A failure after that leaves the
 * question retired for the purge, and is answered as `unfinished`.
 */
export async function removeQuestion(type, filter, req, entry) {
  const Model = MODELS[type];
  const before = await audited(req, async (txn, record) => {
    const retired = await Model.findOneAndUpdate(
      { ...filter, retired: { $ne: true } },
      { $set: { retired: true } },
      { returnDocument: "before", session: txn }
    ).lean();
    if (!retired) return null;
    let takenDown = null;
    // Only a picture question is ever a daily puzzle.
    if (type === "knowledge") {
      takenDown = await removeUnshown(retired.question, txn);
      await withdrawPuzzles({ questionId: retired._id }, txn);
    }
    await QuestionReport.deleteMany(
      { questionId: retired._id },
      { session: txn }
    );
    await record(entry);
    return { ...retired, takenDown };
  });
  if (!before) return null;
  try {
    const inUse = await Lobby.exists({
      ...IN_A_MATCH,
      "gameState.questionIds": before._id
    });
    if (!inUse) {
      // A match that ended since the write above had the picture kept: it goes here, before the
      // question, so a failure leaves the question retired for the purge to retry.
      if (type === "knowledge")
        before.takenDown =
          (await removeUnshown(before.question)) ?? before.takenDown;
      await Model.deleteOne({ _id: before._id, retired: true });
      await dropCorpusRows([before._id]);
    }
  } catch (error) {
    console.error(error);
    return { ...before, unfinished: true };
  }
  return before;
}

// The questions among `questions` whose picture is dealt with; one that failed waits for the next
// run and does not stop the others.
async function withoutPictures(questions) {
  const done = [];
  for (const question of questions) {
    try {
      await removeUnshown(question.question);
      done.push(question);
    } catch (error) {
      console.error(
        "Could not remove the picture of question %s",
        question._id,
        error
      );
    }
  }
  return done;
}

/**
 * Deletes the retired questions that no match uses, with their uploaded pictures; answers how many
 * questions went.
 */
export async function purgeRetiredQuestions() {
  const inUse = await heldQuestionIds();
  let purged = 0;
  for (const [type, Model] of Object.entries(MODELS)) {
    const gone = await Model.find(
      { retired: true, _id: { $nin: inUse } },
      "question"
    ).lean();
    if (type === "knowledge")
      await withdrawPuzzles({
        questionId: { $in: gone.map(({ _id }) => _id) }
      });
    // Pictures go first, so a failure leaves the question for the next run to retry. A classic
    // question's text is no picture, whatever it spells.
    const cleared = type === "knowledge" ? await withoutPictures(gone) : gone;
    const ids = cleared.map(({ _id }) => _id);
    const { deletedCount } = await Model.deleteMany({
      _id: { $in: ids },
      retired: true
    });
    // The questions are gone: their tally and dismissal rows go with them.
    await dropCorpusRows(ids);
    purged += deletedCount;
  }
  // Pictures that were replaced or removed while a round still showed them.
  await withoutPictures(await duePictures());
  return purged;
}
