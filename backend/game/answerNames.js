import mongoose from "mongoose";
import AnswerName, { INDEXES, answerNameUpdate } from "../models/AnswerName.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { PLAYABLE } from "./questionBank.js";

const BUILDING = "answernames_building";
const BATCH = 1000;
const NAMESPACE_NOT_FOUND = 26;

/** The answers of every playable question. */
async function* liveAnswers() {
  const questions = KnowledgeQuestion.find(PLAYABLE, {
    _id: 0,
    correctOption: 1
  })
    .lean()
    .cursor();
  for await (const { correctOption } of questions) yield correctOption;
}

const dropIfThere = (collection) =>
  collection.drop().catch((error) => {
    if (error.code !== NAMESPACE_NOT_FOUND) throw error;
  });

/**
 * Replaces every answer name by the ones `answers` (by default those of the live questions) give,
 * and answers how many names there are. The names are built in a second collection that is
 * renamed over the live one when complete, so a search never sees a partial set and a failed
 * rebuild leaves the previous names in place.
 * shortcut: a question approved while the rebuild reads the questions can be missed; run it
 * when the question bank is quiet, or rerun it.
 */
export async function buildAnswerNames(answers = liveAnswers()) {
  const building = mongoose.connection.collection(BUILDING);
  try {
    await dropIfThere(building);
    for (const [fields, options] of INDEXES)
      await building.createIndex(fields, options);

    let ops = [];
    const flush = async () => {
      // Ordered, so two questions with the same name in one batch add up instead of colliding.
      if (ops.length) await building.bulkWrite(ops, { ordered: true });
      ops = [];
    };
    for await (const answer of answers) {
      const change = answerNameUpdate(answer, 1);
      if (change)
        ops.push({
          updateOne: {
            filter: change.filter,
            update: change.update,
            upsert: true
          }
        });
      if (ops.length >= BATCH) await flush();
    }
    await flush();
    await building.rename(AnswerName.collection.collectionName, {
      dropTarget: true
    });
  } catch (error) {
    await dropIfThere(building).catch((cleanup) =>
      console.error("Removing the unfinished answer names failed:", cleanup)
    );
    throw error;
  }
  return AnswerName.countDocuments();
}

/** Builds the names when there are none yet, so a first deploy has suggestions. */
export async function backfillAnswerNames() {
  if ((await AnswerName.estimatedDocumentCount()) === 0)
    return buildAnswerNames();
  return null;
}
