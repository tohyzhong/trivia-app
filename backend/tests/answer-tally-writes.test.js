import { describe, expect, it } from "vitest";
import { tallyWrongAnswers } from "../game/answerTally.js";
import AnswerName from "../models/AnswerName.js";
import AnswerTally from "../models/AnswerTally.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";

// The tally is kept only for a question still stored with the answer the round was played with.
const questionOf = (correctOption) =>
  KnowledgeQuestion.create({
    question: "meme.jpg",
    correctOption,
    difficulty: 1
  });

const knownNames = (...norms) =>
  AnswerName.create(norms.map((norm) => ({ name: norm, norm, count: 1 })));

const tallied = async () =>
  (await AnswerTally.find().lean()).map(({ norm }) => norm).sort();

describe("what the tally of wrong answers stores", () => {
  it("stores a known answer name of two characters", async () => {
    await knownNames("oz");

    await tallyWrongAnswers(["Oz"], await questionOf("Doge"), new Date());

    expect(await tallied()).toEqual(["oz"]);
  });

  it("keeps the first 40 characters of a longer typed text", async () => {
    await knownNames("doge");
    const typed = `Doge${"!".repeat(60)}`;

    await tallyWrongAnswers([typed], await questionOf("Shiba"), new Date());

    const row = await AnswerTally.findOne().lean();
    expect(row.sample).toBe(`Doge${"!".repeat(36)}`);
  });

  it("stores the typed answers of a direct call with a number among them", async () => {
    await knownNames("doge");

    await tallyWrongAnswers([3, "Doge"], await questionOf("Shiba"), new Date());

    expect(await tallied()).toEqual(["doge"]);
  });

  it("stores the other answers when the write of one fails", async () => {
    await knownNames("doge", "pepe");
    const question = await questionOf("Shiba");
    // A count that is not a number makes the database refuse the increment of this row only.
    await AnswerTally.collection.insertOne({
      questionId: question._id,
      norm: "doge",
      count: "broken"
    });

    await tallyWrongAnswers(["Doge", "Pepe"], question, new Date());

    expect(await AnswerTally.countDocuments({ norm: "pepe" })).toBe(1);
  });
});
