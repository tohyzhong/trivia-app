import mongoose from "mongoose";

/**
 * One player's report of one question. A row stays when an admin keeps or approves the question,
 * marked `settled`, so the same player cannot report it again.
 */
const questionReportSchema = new mongoose.Schema({
  questionId: { type: mongoose.Schema.Types.ObjectId, required: true },
  reporter: { type: String, required: true },
  reason: { type: String, required: true },
  at: { type: Date, default: Date.now },
  settled: { type: Boolean }
});

// The database settles parallel reports: a player counts once per question.
questionReportSchema.index({ questionId: 1, reporter: 1 }, { unique: true });

const QuestionReport = mongoose.model("QuestionReport", questionReportSchema);

// Marks a question's reports as decided on: admins are no longer shown their reasons.
export const settleReports = (questionId, session) =>
  QuestionReport.updateMany(
    { questionId },
    { $set: { settled: true } },
    { session }
  );

export default QuestionReport;
