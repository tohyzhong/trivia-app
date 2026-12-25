import mongoose from "mongoose";
import { addModerationFields } from "./moderationFields.js";

const classicQuestionSchema = new mongoose.Schema({
  question: { type: String, required: true },
  options: [{ type: String, required: true }],
  correctOption: { type: Number, required: true },
  explanation: { type: String, required: true },
  category: { type: String, required: true, default: "General" },
  difficulty: { type: Number, required: true, default: 1 },
  approved: { type: Boolean },
  createdBy: { type: String },
  approvedBy: { type: String },
  // Play statistics, added to at every round close (`$inc` creates them on older questions);
  // `picks` counts how often each option, "1" to "4", was chosen.
  stats: {
    answered: { type: Number, default: 0 },
    correct: { type: Number, default: 0 },
    lastShownAt: { type: Date },
    picks: { type: Map, of: Number }
  }
});
addModerationFields(classicQuestionSchema);
// The corpus signals read the questions with enough answers.
classicQuestionSchema.index({ "stats.answered": 1 });

const ClassicQuestion = mongoose.model(
  "ClassicQuestion",
  classicQuestionSchema
);

export default ClassicQuestion;
