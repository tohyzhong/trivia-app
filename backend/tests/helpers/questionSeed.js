import ClassicQuestion from "../../models/ClassicQuestion.js";
import KnowledgeQuestion from "../../models/KnowledgeQuestion.js";
import { createUser } from "./users.js";

// Contributor whose questions are approved or rejected; moderation mail goes to this address.
export const CONTRIBUTOR_EMAIL = "test@xyz.com";

// A contributor and, per quiz type, one approved and one waiting question.
export async function seedQuestions() {
  await createUser({ username: "basic_user", email: CONTRIBUTOR_EMAIL });

  await ClassicQuestion.insertMany([
    {
      question: "What is the capital of France?",
      options: ["Paris", "London", "Berlin", "Madrid"],
      correctOption: 1,
      explanation: "Paris is the capital of France.",
      category: "Community",
      difficulty: 1,
      approved: false,
      createdBy: "admin_user"
    },
    {
      question: "What is 2 + 2?",
      options: ["3", "4", "5", "6"],
      correctOption: 2,
      explanation: "2 + 2 equals 4.",
      category: "Math",
      difficulty: 1,
      approved: true,
      createdBy: "superadmin_user"
    }
  ]);

  await KnowledgeQuestion.insertMany([
    {
      question: "blue.jpg",
      correctOption: "Blue Chinese Man",
      difficulty: 2,
      approved: false,
      createdBy: "admin_user"
    },
    {
      question: "green.jpg",
      correctOption: "Mike Wazowski",
      difficulty: 1,
      approved: true,
      createdBy: "superadmin_user"
    }
  ]);
}
