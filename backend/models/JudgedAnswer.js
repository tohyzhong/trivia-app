import mongoose from "mongoose";

const KEPT_SECONDS = 180 * 24 * 60 * 60;

/**
 * What the judging service said of one near miss of a Knowledge question, so it is asked once.
 * It holds the normalised text only: no player and no lobby.
 */
const judgedAnswerSchema = new mongoose.Schema({
  questionId: { type: mongoose.Schema.Types.ObjectId, required: true },
  norm: { type: String, required: true },
  // The answer the text was judged against: an edited answer is judged anew. The aliases sent with
  // it are not part of the key, so editing only the aliases keeps the verdict.
  canonical: { type: String, required: true },
  accepted: { type: Boolean, required: true },
  at: { type: Date, default: Date.now, expires: KEPT_SECONDS }
});

// One verdict a question, answer and text: the first one stored is the one every round scores by.
judgedAnswerSchema.index(
  { questionId: 1, canonical: 1, norm: 1 },
  { unique: true }
);

export default mongoose.model("JudgedAnswer", judgedAnswerSchema);
