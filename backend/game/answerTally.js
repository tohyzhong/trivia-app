import AnswerName from "../models/AnswerName.js";
import AnswerTally from "../models/AnswerTally.js";
import { isBlocked } from "../utils/textSafety.js";
import { isNearMiss } from "./nearMiss.js";
import { isCorrect, normalizeAnswer } from "./rules.js";

const MIN_CHARS = 2;
const MAX_CHARS = 40;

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

    const canonical = normalizeAnswer(String(question.correctOption));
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
        near: isNearMiss(answer.norm, canonical)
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
    // Unordered: one failed upsert (a duplicate-key race with another lobby) does not drop the rest.
    if (ops.length) await AnswerTally.bulkWrite(ops, { ordered: false });
  } catch (error) {
    console.error("Answer tally failed", error);
  }
}
