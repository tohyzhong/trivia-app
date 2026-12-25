import { beforeEach, describe, it, expect } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { SEEDED_PICTURE, storedPicture } from "./helpers/pictures.js";
import { RIGHTS } from "./helpers/rights.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

beforeEach(async () => {
  await createUser({ username: "basic_user" });
});

beforeEach(() => storedPicture());

describe("POST /request", () => {
  it("should reject unauthenticated users", async () => {
    const res = await request.post("/api/questions/request").send({});
    expect(res.status).toBe(401);
  });

  it("should return 400 for invalid input", async () => {
    const res = await request
      .post("/api/questions/request")
      .set("Cookie", fixtures.basic.cookie)
      .send({
        question: "Incomplete",
        options: ["A", "B"],
        correctOption: 2,
        explanation: "",
        category: "Community",
        difficulty: 2,
        approved: false,
        createdBy: "basic_user"
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("A question needs 4 options.");
  });

  it("should submit a valid question", async () => {
    const payload = {
      question: "What is a country?",
      options: ["Berlin", "France", "Madrid", "Rome"],
      correctOption: 2,
      explanation: "The rest are cities.",
      category: "Community",
      difficulty: 3,
      approved: false,
      createdBy: "basic_user"
    };

    const res = await request
      .post("/api/questions/request")
      .set("Cookie", fixtures.basic.cookie)
      .send(payload);

    expect(res.status).toBe(201);
    expect(res.body.message).toBe("Question submitted successfully.");

    const stored = await ClassicQuestion.findOne({
      question: new RegExp("country")
    });

    expect(stored).not.toBeNull();
    expect(stored?.question).toContain(
      `[Contributed by ${fixtures.basic.username}]`
    );
    expect(stored?.approved).toBe(false);
    expect(stored?.options).toEqual(payload.options);
    expect(stored?.correctOption).toBe(payload.correctOption);
    expect(stored?.explanation).toBe(payload.explanation);
    expect(stored?.category).toBe(payload.category);
    expect(stored?.difficulty).toBe(payload.difficulty);
  });
});

describe("POST /requestknowledge", () => {
  it("should reject unauthenticated users", async () => {
    const res = await request.post("/api/questions/requestknowledge").send({});
    expect(res.status).toBe(401);
  });

  it("should return 400 for invalid input", async () => {
    const res = await request
      .post("/api/questions/requestknowledge")
      .set("Cookie", fixtures.basic.cookie)
      .send({
        question: SEEDED_PICTURE,
        answer: "Meme123",
        rights: RIGHTS
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(
      "Please enter a valid difficulty between 1 and 5 (inclusive)"
    );
  });

  it("should submit a valid knowledge question", async () => {
    const payload = {
      question: SEEDED_PICTURE,
      answer: "Meme123",
      difficulty: 1,
      rights: RIGHTS,
      createdBy: "basic_user"
    };

    const res = await request
      .post("/api/questions/requestknowledge")
      .set("Cookie", fixtures.basic.cookie)
      .send(payload);

    expect(res.status).toBe(201);
    expect(res.body.message).toBe("Question submitted successfully.");

    const stored = await KnowledgeQuestion.findOne({
      question: payload.question
    });

    expect(stored).not.toBeNull();
    expect(stored?.correctOption).toBe(payload.answer);
    expect(stored?.difficulty).toBe(payload.difficulty);
    expect(stored?.approved).toBe(false);
    expect(stored?.createdBy).toBe(fixtures.basic.username);
  });
});
