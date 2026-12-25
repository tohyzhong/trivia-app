import AnswerName from "../models/AnswerName.js";
import AnswerTally from "../models/AnswerTally.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { isBlocked } from "../utils/textSafety.js";
import { isNearAnswer } from "./nearMiss.js";
import { asPlayed } from "./questionBank.js";
import { isCorrect, normalizeAnswer } from "./rules.js";

export const MIN_CHARS = 2;
export const MAX_CHARS = 40;

/**
 * Adds the wrong typed answers of a closed Knowledge round to the question's tally: those that are
 * a near miss of the correct answer or are the name of a known answer. Free text matching
 * neither is never stored, and neither is who typed it. One write per round; a failure is logged
 * and never undoes the close, which is already stored.
 * @param {(number | string)[]} options the round's answers (`answersOf`)
 * @param {{ _id: unknown, correctOption?: unknown }} question
 * @param {Date} now
 */
export async function tallyWrongAnswers(options, question, now) {
  try {
    const wrong = options
      .filter(
        (option) =>
          typeof option === "string" &&
          !isCorrect("knowledge", option, question)
      )
      .map((sample) => ({ sample, norm: normalizeAnswer(sample) }))
      .filter(
        ({ norm }) =>
          [...norm].length >= MIN_CHARS && [...norm].length <= MAX_CHARS
      )
      .filter(({ sample }) => !isBlocked(sample));
    if (!wrong.length) return;

    const known = new Set(
      (
        await AnswerName.find(
          { norm: { $in: wrong.map(({ norm }) => norm) } },
          { _id: 0, norm: 1 }
        ).lean()
      ).map(({ norm }) => norm)
    );
    const ops = wrong
      .map((answer) => ({
        ...answer,
        near: isNearAnswer(answer.sample, question)
      }))
      .filter(({ norm, near }) => near || known.has(norm))
      .map(({ sample, norm, near }) => ({
        updateOne: {
          filter: { questionId: question._id, norm },
          update: {
            $inc: { count: 1 },
            $set: { lastAt: now, nearMiss: near },
            $setOnInsert: { sample: sample.slice(0, MAX_CHARS) }
          },
          upsert: true
        }
      }));
    if (!ops.length) return;

    // Rows judged against an answer that was edited while the round was open would be false ones.
    // shortcut: an edit between this read and the write still lands them; a few milliseconds.
    const asked = await KnowledgeQuestion.exists(
      asPlayed("knowledge", question)
    );
    // Unordered: one failed upsert (a duplicate-key race with another lobby) does not drop the rest.
    if (asked) await AnswerTally.bulkWrite(ops, { ordered: false });
  } catch (error) {
    console.error("Answer tally failed", error);
  }
}
