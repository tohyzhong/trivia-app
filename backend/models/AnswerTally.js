import mongoose from "mongoose";

const NINETY_DAYS_S = 90 * 24 * 60 * 60;

/**
 * How often a wrong typed answer to a Knowledge question was given, for later spelling and
 * answer-key review. It holds the normalised text only: no player and no lobby. A row of kind
 * "prompt" is an unlisted answer to a prompt, its `questionId` the prompt's, awaiting staff.
 */
const answerTallySchema = new mongoose.Schema({
  questionId: { type: mongoose.Schema.Types.ObjectId, required: true },
  norm: { type: String, required: true },
  sample: { type: String, required: true },
  count: { type: Number, required: true, default: 0 },
  nearMiss: { type: Boolean, required: true, default: false },
  lastAt: { type: Date, required: true },
  kind: { type: String, enum: ["prompt"] }
});

answerTallySchema.index({ questionId: 1, norm: 1 }, { unique: true });
// The corpus signals look for the near misses typed most.
answerTallySchema.index({ nearMiss: 1, count: -1 });
// A one-off answer expires; a tally that reached 3 is a pattern and stays for review.
answerTallySchema.index(
  { lastAt: 1 },
  {
    expireAfterSeconds: NINETY_DAYS_S,
    partialFilterExpression: { count: { $lt: 3 } }
  }
);

// A row with a `kind` belongs to something else: it is not a wrong answer.
export const WRONG_ANSWERS = { kind: { $exists: false } };

export default mongoose.model("AnswerTally", answerTallySchema);
