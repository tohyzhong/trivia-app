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
  createdBy: { type: String, ref: "User" },
  approvedBy: { type: String, ref: "User" }
});
addModerationFields(classicQuestionSchema);

const ClassicQuestion = mongoose.model(
  "ClassicQuestion",
  classicQuestionSchema
);

export default ClassicQuestion;
