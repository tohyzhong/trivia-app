import ClassicQuestion from "../../models/ClassicQuestion.js";
import KnowledgeQuestion from "../../models/KnowledgeQuestion.js";
import { fakeClient } from "./jevFake.js";
import { SEEDED_PICTURE } from "./pictures.js";

// The service's reply: how likely each of the three faults is, and the quality as the index of one
// of the five levels, 0 for the lowest.
export const reply = ({
  toxic = 0.1,
  unsafe = 0.1,
  spam = 0.1,
  score = 4
} = {}) => ({
  answers: {
    toxic: { type: "noul", noul: toxic },
    unsafe: { type: "noul", noul: unsafe },
    spam: { type: "noul", noul: spam },
    quality: { type: "score", score }
  }
});
export const answering = (values) => fakeClient(async () => reply(values));
// A service whose answer the test gives when it chooses to.
export const held = () => {
  const pending = {};
  pending.client = fakeClient(
    () => new Promise((resolve) => (pending.answer = resolve))
  );
  return pending;
};

export const CLASSIC = {
  question: "Which dog is the face of Doge?",
  options: ["Kabosu", "Cheems", "Balltze", "Hachiko"],
  correctOption: 1,
  explanation: "Kabosu was photographed in 2010.",
  category: "Community",
  difficulty: 1
};
export const ANSWER = "Grumpy Cat";

export const waitingClassic = (fields) =>
  ClassicQuestion.create({
    ...CLASSIC,
    question: `[Contributed by ann] ${CLASSIC.question}`,
    approved: false,
    createdBy: "ann",
    ...fields
  });
export const waitingKnowledge = (fields) =>
  KnowledgeQuestion.create({
    question: SEEDED_PICTURE,
    correctOption: ANSWER,
    difficulty: 1,
    approved: false,
    createdBy: "ann",
    ...fields
  });

export const screenNow = async (doc) => {
  const { screenSubmission } = await import("../../utils/screen.js");
  await screenSubmission(doc);
};
export const screenOfDoc = async (doc) =>
  (await doc.constructor.findById(doc._id).lean()).screen;
