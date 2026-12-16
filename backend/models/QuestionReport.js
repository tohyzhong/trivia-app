import mongoose from "mongoose";

/**
 * One player's report of one question. A row stays when an admin keeps the question, so the same
 * player cannot report it again.
 */
const questionReportSchema = new mongoose.Schema({
  questionId: { type: mongoose.Schema.Types.ObjectId, required: true },
  reporter: { type: String, required: true },
  reason: { type: String, required: true },
  at: { type: Date, default: Date.now }
});

// The database settles parallel reports: a player counts once per question.
questionReportSchema.index({ questionId: 1, reporter: 1 }, { unique: true });

export default mongoose.model("QuestionReport", questionReportSchema);
