import mongoose from "mongoose";
import { addModerationFields } from "./moderationFields.js";

const knowledgeQuestionSchema = new mongoose.Schema({
  question: { type: String, required: true },
  correctOption: { type: String, required: true },
  // Other accepted spellings of the answer, normalised as the answer tally stores them. Absent
  // until an admin accepts one.
  aliases: {
    type: [{ type: String, required: true, trim: true, maxlength: 60 }],
    default: undefined,
    validate: (list) => list === undefined || list.length <= 10
  },
  difficulty: { type: Number, required: true },
  approved: { type: Boolean },
  createdBy: { type: String },
  approvedBy: { type: String },
  // Who said the picture may be used, and where it comes from. Absent on questions stored
  // before the claim was asked for.
  rights: {
    confirmedBy: { type: String },
    source: { type: String },
    at: { type: Date }
  },
  // Play statistics, added to at every round close (`$inc` creates them on older questions).
  stats: {
    answered: { type: Number, default: 0 },
    correct: { type: Number, default: 0 },
    lastShownAt: { type: Date }
  }
});
addModerationFields(knowledgeQuestionSchema);
// The corpus signals read the questions with enough answers.
knowledgeQuestionSchema.index({ "stats.answered": 1 });

const KnowledgeQuestion = mongoose.model(
  "KnowledgeQuestion",
  knowledgeQuestionSchema
);

export default KnowledgeQuestion;
