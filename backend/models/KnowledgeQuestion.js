import mongoose from "mongoose";
import { addModerationFields } from "./moderationFields.js";

const knowledgeQuestionSchema = new mongoose.Schema({
  question: { type: String, required: true },
  correctOption: { type: String, required: true },
  difficulty: { type: Number, required: true },
  approved: { type: Boolean, default: true },
  createdBy: { type: String, ref: "User" },
  approvedBy: { type: String, ref: "User" }
});
addModerationFields(knowledgeQuestionSchema);

const KnowledgeQuestion = mongoose.model(
  "KnowledgeQuestion",
  knowledgeQuestionSchema
);

export default KnowledgeQuestion;
