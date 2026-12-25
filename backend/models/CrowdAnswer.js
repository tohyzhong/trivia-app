import mongoose from "mongoose";

/**
 * The answer an account first gave to a prompt, which is the one later tier counts use. `answer`
 * is the listed answer's id, or null for an answer not on the list; an unlisted one also keeps its
 * normalised text, so the nightly re-tiering counts it for the listed answer it becomes.
 */
const crowdAnswerSchema = new mongoose.Schema({
  prompt: { type: mongoose.Schema.Types.ObjectId, required: true },
  user: { type: String, required: true },
  answer: { type: mongoose.Schema.Types.ObjectId, default: null },
  // kept only with a null `answer`, until the account is deleted
  text: { type: String },
  at: { type: Date, required: true }
});

crowdAnswerSchema.index({ prompt: 1, user: 1 }, { unique: true });

export default mongoose.model("CrowdAnswer", crowdAnswerSchema);
