import mongoose from "mongoose";
import { normalizeAnswer } from "../game/rules.js";

/**
 * One searchable answer name per normalised spelling, derived from the live knowledge questions.
 * `tokens` holds every suffix that starts at a later word ("lord of the rings" gives "of the
 * rings", "the rings" and "rings"), so a prefix range query on it finds a name from any of its words.
 */
const answerNameSchema = new mongoose.Schema({
  name: { type: String, required: true },
  norm: { type: String, required: true },
  tokens: { type: [String], default: [] },
  count: { type: Number, required: true, default: 0 }
});

// Two spellings that normalise alike are one name: `norm` is the upsert key and the whole-name
// prefix index. A rebuild creates the same indexes on the collection it builds.
export const INDEXES = [
  [{ norm: 1 }, { unique: true }],
  [{ tokens: 1 }, {}]
];
for (const [fields, options] of INDEXES)
  answerNameSchema.index(fields, options);

const AnswerName = mongoose.model("AnswerName", answerNameSchema);

const suffixesFromSecondWord = (norm) => {
  const words = norm.split(" ");
  return words.slice(1).map((_, i) => words.slice(i + 1).join(" "));
};

/**
 * The update that counts `delta` more questions for an answer, creating its name when new; null
 * for an answer with no letters or digits (it can never be searched for). A canonical answer
 * stored as a number counts as its text, as when answers are compared.
 */
export function answerNameUpdate(answer, delta) {
  const name = typeof answer === "number" ? String(answer) : answer;
  const norm = typeof name === "string" ? normalizeAnswer(name) : "";
  if (!norm) return null;
  return {
    filter: { norm },
    update: {
      $inc: { count: delta },
      $setOnInsert: { name, tokens: suffixesFromSecondWord(norm) }
    }
  };
}

/**
 * Counts `delta` more live questions for an answer; a name left with none is dropped. Changes
 * from parallel requests can land out of order, so a count may dip below zero for a moment (a
 * name with no count above zero is never suggested) and is dropped only when it is exactly zero.
 */
export async function adjustAnswerName(answer, delta) {
  const change = answerNameUpdate(answer, delta);
  if (!change) return;
  const kept = await AnswerName.findOneAndUpdate(change.filter, change.update, {
    upsert: true,
    returnDocument: "after"
  }).lean();
  if (kept.count === 0)
    await AnswerName.deleteOne({ ...change.filter, count: 0 });
}

export default AnswerName;
