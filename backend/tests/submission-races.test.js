import { describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { storedPicture } from "./helpers/pictures.js";
import { RIGHTS } from "./helpers/rights.js";
import { request } from "./helpers/testApp.js";
import { concurrently } from "./helpers/concurrently.js";
import { fixtures } from "./helpers/users.js";

const classicBody = (question) => ({
  question,
  options: ["a", "b", "c", "d"],
  correctOption: 1,
  explanation: "because",
  category: "Community",
  difficulty: 1,
  approved: false
});

const submitClassic = (question, cookie = fixtures.basic.cookie) =>
  request
    .post("/api/questions/request")
    .set("Cookie", cookie)
    .send(classicBody(question));

const submitKnowledge = (question) =>
  request
    .post("/api/questions/requestknowledge")
    .set("Cookie", fixtures.basic.cookie)
    .send({ question, answer: "An answer", difficulty: 1, rights: RIGHTS });

const waiting = (Model) =>
  Model.countDocuments({ createdBy: fixtures.basic.username, approved: false });

describe("parallel submissions", () => {
  it("store at most 20 waiting classic questions out of 60 sent at once", async () => {
    const responses = await concurrently(60, (i) =>
      submitClassic(`Parallel question ${i}`)
    );

    const created = responses.filter((res) => res.status === 201).length;
    expect(await waiting(ClassicQuestion)).toBe(20);
    expect(created).toBe(20);
    expect(responses.filter((res) => res.status === 429).length).toBe(40);
  });

  it("store at most 20 waiting knowledge questions out of 40 sent at once", async () => {
    const pictures = await Promise.all(
      Array.from({ length: 40 }, (_, i) => storedPicture(`parallel${i}`))
    );

    await concurrently(40, (i) => submitKnowledge(pictures[i]));

    expect(await waiting(KnowledgeQuestion)).toBe(20);
  });

  it("store one of 10 identical classic questions sent at once", async () => {
    const responses = await concurrently(10, () =>
      submitClassic("Which ocean is the deepest?")
    );

    expect(responses.filter((res) => res.status === 201)).toHaveLength(1);
    expect(responses.filter((res) => res.status === 409)).toHaveLength(9);
    expect(await ClassicQuestion.countDocuments({})).toBe(1);
  });

  it("store one of 10 identical knowledge questions sent at once", async () => {
    const picture = await storedPicture("same");

    await concurrently(10, () => submitKnowledge(picture));

    expect(await KnowledgeQuestion.countDocuments({})).toBe(1);
  });

  it("free a slot when a waiting question is approved", async () => {
    for (let i = 0; i < 20; i++) await submitClassic(`Slot question ${i}`);
    await ClassicQuestion.updateOne(
      { createdBy: fixtures.basic.username },
      { approved: true }
    );

    const res = await submitClassic("One more after an approval");

    expect(res.status).toBe(201);
  });
});

describe("repeat detection", () => {
  it("treats a stored approved question with no approved flag as approved", async () => {
    await ClassicQuestion.collection.insertOne({
      question: "Which gas do plants take in?",
      options: ["a", "b", "c", "d"],
      correctOption: 1,
      explanation: "e",
      category: "Science",
      difficulty: 1
    });

    expect((await submitClassic("which gas do plants take in?")).status).toBe(
      409
    );
  });

  it("ignores non-breaking spaces and other spacing on both sides", async () => {
    await ClassicQuestion.insertMany([
      {
        ...classicBody("[Contributed by x] Which planet is red?"),
        approved: true
      }
    ]);

    const stored = await submitClassic("Which planet is red?");
    const spaced = await submitClassic("  Which   planet is red?  ");

    expect([stored.status, spaced.status]).toEqual([409, 409]);
  });

  it("does not treat a different question as a repeat", async () => {
    await submitClassic("Which planet is red?");

    expect((await submitClassic("Which planet is blue?")).status).toBe(201);
  });
});
