import mongoose from "mongoose";

/** A signal an admin has waved away, so that the same one is not raised again. */
const corpusDismissalSchema = new mongoose.Schema({
  questionId: { type: mongoose.Schema.Types.ObjectId, required: true },
  key: { type: String, required: true },
  by: { type: String },
  at: { type: Date, default: Date.now }
});

corpusDismissalSchema.index({ questionId: 1, key: 1 }, { unique: true });

export default mongoose.model("CorpusDismissal", corpusDismissalSchema);
