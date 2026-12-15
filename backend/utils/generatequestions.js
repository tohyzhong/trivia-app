import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";

export const getQuestionById = async (questionId) => {
  const question = await ClassicQuestion.collection.findOne({
    _id: questionId
  });
  return question;
};

export const getKnowledgeQuestionById = async (questionId) => {
  const question = await KnowledgeQuestion.collection.findOne({
    _id: questionId
  });
  return question;
};
