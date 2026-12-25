import ClassicQuestion from "../../models/ClassicQuestion.js";
import KnowledgeQuestion from "../../models/KnowledgeQuestion.js";
import { request } from "./testApp.js";
import { fixtures } from "./users.js";

export const TYPO = "distracted boyfreind";
const DAY_MS = 24 * 60 * 60 * 1000;
export const daysAgo = (days) => new Date(Date.now() - days * DAY_MS);

export const classic = (fields = {}) => ({
  question: "Which meme?",
  options: ["A", "B", "C", "D"],
  correctOption: 1,
  explanation: "Because.",
  category: "General",
  difficulty: 1,
  approved: true,
  ...fields
});

export const target = (fields = {}) =>
  KnowledgeQuestion.create({
    question: "meme.jpg",
    correctOption: "Distracted Boyfriend",
    difficulty: 1,
    approved: true,
    ...fields
  });

export const nearMiss = (question, norm = TYPO, count = 3, fields = {}) => ({
  questionId: question._id,
  norm,
  sample: norm,
  count,
  nearMiss: true,
  lastAt: new Date(),
  ...fields
});

/**
 * 25 answered classic questions, question k right 97 - 2 * (k - 1) times of 100, labelled by rank
 * (five of each, 1 to 5) except that the first and the last have each other's label. The first is
 * labelled 5 and should be 1.
 */
export const swappedBank = () =>
  ClassicQuestion.insertMany(
    Array.from({ length: 25 }, (_, i) =>
      classic({
        difficulty: i === 0 ? 5 : i === 24 ? 1 : Math.floor(i / 5) + 1,
        stats: { answered: 100, correct: 97 - 2 * i }
      })
    )
  );

export const signalsOf = (query, as = fixtures.admin) =>
  request
    .get("/api/admin/corpus/signals")
    .query(query)
    .set("Cookie", as.cookie);

export const keysOf = (res) => res.body.signals.map((signal) => signal.key);
