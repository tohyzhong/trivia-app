import ClassicQuestion from "../models/ClassicQuestion.js";
import { withdrawPuzzles } from "../models/DailyPuzzle.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Lobby, { IN_A_MATCH, heldQuestionIds } from "../models/Lobby.js";
import QuestionReport from "../models/QuestionReport.js";
import { audited } from "../utils/audit.js";
import { duePictures, removeUnshown } from "../utils/pictures.js";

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

// This many reports hide a community question until an admin decides.
const REPORTS_TO_HIDE = 3;

// Community mode is the separate bank of player contributions that no moderator has approved yet.
const COMMUNITY = {
  approved: false,
  retired: { $ne: true },
  // `$not`, so that a question without a count matches.
  reportCount: { $not: { $gte: REPORTS_TO_HIDE } }
};

/**
 * Draws `count` distinct questions at random, uniformly, from the questions a match may use. A
 * classic draw takes `categories` (Community alone draws the contributions) and a knowledge draw
 * takes `community`; `difficulty` is the highest allowed.
 * @param {{type: "classic" | "knowledge", count: number, difficulty: number,
 *   categories?: string[], community?: boolean}} options
 */
export async function draw({
  type,
  count,
  difficulty,
  categories,
  community = false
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
    const { deletedCount } = await Model.deleteMany({
      _id: { $in: cleared.map(({ _id }) => _id) }
    });
    purged += deletedCount;
  }
  // Pictures that were replaced or removed while a round still showed them.
  await withoutPictures(await duePictures());
  return purged;
}
