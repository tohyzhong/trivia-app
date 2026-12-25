import { beforeEach, describe, it, expect } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import mongoose from "mongoose";
import {
  SEEDED_PICTURE,
  expectAttachedPicture,
  storedPicture
} from "./helpers/pictures.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";
import { CONTRIBUTOR_EMAIL, seedQuestions } from "./helpers/questionSeed.js";

beforeEach(seedQuestions);

beforeEach(() => storedPicture());

describe("PUT /approve-classic/:questionId", () => {
  let classicQuestionId;

  beforeEach(async () => {
    const created = await ClassicQuestion.create({
      question: "What is 1 + 1?",
      options: ["1", "2", "3", "4"],
      correctOption: 2,
      explanation: "1 + 1 equals 2.",
      category: "Community",
      difficulty: 1,
      approved: false,
      createdBy: "basic_user"
    });
    classicQuestionId = created._id.toString();
  });

  it("should deny access to normal users", async () => {
    const res = await request
      .put(`/api/questions/approve-classic/${classicQuestionId}`)
      .set("Cookie", fixtures.basic.cookie)
      .send({ category: "Math", difficulty: 2 });

    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it("should return 400 if difficulty is invalid", async () => {
    const res = await request
      .put(`/api/questions/approve-classic/${classicQuestionId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ category: "Math", difficulty: 6 });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(
      "Please enter a valid difficulty between 1 and 5 (inclusive)"
    );

    const res2 = await request
      .put(`/api/questions/approve-classic/${classicQuestionId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ category: "Math", difficulty: 0 });

    expect(res2.status).toBe(400);
    expect(res2.body.message).toBe(
      "Please enter a valid difficulty between 1 and 5 (inclusive)"
    );
  });

  it("should return 404 if the question does not exist", async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const res = await request
      .put(`/api/questions/approve-classic/${fakeId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ category: "Math", difficulty: 3 });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Question not found.");
  });

  it("should approve the question and update fields correctly (admin) and email", async () => {
    const res = await request
      .put(`/api/questions/approve-classic/${classicQuestionId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ category: "Math", difficulty: 4 });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Question approved successfully");

    const updated = await ClassicQuestion.findById(classicQuestionId).lean();
    expect(updated).toMatchObject({
      approved: true,
      approvedBy: "admin",
      category: "Math",
      difficulty: 4,
      question: "What is 1 + 1?",
      options: ["1", "2", "3", "4"],
      correctOption: 2,
      explanation: "1 + 1 equals 2.",
      createdBy: "basic_user"
    });

    const [approval] = mail.to(CONTRIBUTOR_EMAIL);
    expect(approval.html).toContain("What is 1 + 1?");
    expect(approval.html).toContain("<strong>Category:</strong> Math");
    expect(approval.html).toContain("<strong>Difficulty:</strong> 4");
  });

  it("should allow superadmin to approve another question and email", async () => {
    const another = await ClassicQuestion.create({
      question: "What is the capital of Japan?",
      options: ["Seoul", "Beijing", "Tokyo", "Bangkok"],
      correctOption: 3,
      explanation: "Tokyo is the capital of Japan.",
      category: "Community",
      difficulty: 1,
      approved: false,
      createdBy: "basic_user"
    });

    const res = await request
      .put(`/api/questions/approve-classic/${another._id}`)
      .set("Cookie", fixtures.superadmin.cookie)
      .send({ category: "Geography", difficulty: 2 });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Question approved successfully");

    const updated = await ClassicQuestion.findById(another._id).lean();
    expect(updated).toMatchObject({
      approved: true,
      approvedBy: "superadmin",
      category: "Geography",
      difficulty: 2,

      question: "What is the capital of Japan?",
      options: ["Seoul", "Beijing", "Tokyo", "Bangkok"],
      correctOption: 3,
      explanation: "Tokyo is the capital of Japan.",
      createdBy: "basic_user"
    });

    const [approval] = mail.to(CONTRIBUTOR_EMAIL);
    expect(approval.html).toContain("What is the capital of Japan?");
    expect(approval.html).toContain("<strong>Category:</strong> Geography");
    expect(approval.html).toContain("<strong>Difficulty:</strong> 2");
  });
});

describe("PUT /approve-knowledge/:questionId", () => {
  let knowledgeQuestionId;

  beforeEach(async () => {
    const created = await KnowledgeQuestion.create({
      question: SEEDED_PICTURE,
      correctOption: "Success Kid",
      difficulty: 1,
      approved: false,
      createdBy: "basic_user"
    });

    knowledgeQuestionId = created._id.toString();
  });

  it("should deny access to normal users", async () => {
    const res = await request
      .put(`/api/questions/approve-knowledge/${knowledgeQuestionId}`)
      .set("Cookie", fixtures.basic.cookie)
      .send({ difficulty: 3 });

    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it("should return 400 for invalid difficulty", async () => {
    const res = await request
      .put(`/api/questions/approve-knowledge/${knowledgeQuestionId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ difficulty: 6 });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(
      "Please enter a valid difficulty between 1 and 5 (inclusive)"
    );

    const res2 = await request
      .put(`/api/questions/approve-knowledge/${knowledgeQuestionId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ difficulty: 0 });

    expect(res2.status).toBe(400);
    expect(res2.body.message).toBe(
      "Please enter a valid difficulty between 1 and 5 (inclusive)"
    );
  });

  it("should return 404 for non-existent question", async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const res = await request
      .put(`/api/questions/approve-knowledge/${fakeId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ difficulty: 2 });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Question not found.");
  });

  it("should approve the knowledge question correctly (admin) and email", async () => {
    const res = await request
      .put(`/api/questions/approve-knowledge/${knowledgeQuestionId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ difficulty: 2 });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Question approved successfully");

    const updated =
      await KnowledgeQuestion.findById(knowledgeQuestionId).lean();
    expect(updated).toMatchObject({
      approved: true,
      approvedBy: "admin",
      difficulty: 2,

      question: SEEDED_PICTURE,
      correctOption: "Success Kid",
      createdBy: "basic_user"
    });

    const [approval] = mail.to(CONTRIBUTOR_EMAIL);
    expect(approval.html).toContain("Success Kid");
    expectAttachedPicture(approval);
    expect(approval.html).toContain("<strong>Difficulty:</strong> 2");
  });

  it("refuses a waiting question whose picture is not stored", async () => {
    // A well-formed address that names no stored picture: an outside upload.
    const missing = await KnowledgeQuestion.create({
      question: `/api/pictures/${"cd".repeat(32)}.webp`,
      correctOption: "Sigma",
      difficulty: 1,
      approved: false,
      createdBy: "basic_user"
    });

    const res = await request
      .put(`/api/questions/approve-knowledge/${missing._id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ difficulty: 2 });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Upload a picture for this question.");
    expect(
      await KnowledgeQuestion.exists({ _id: missing._id, approved: false })
    ).not.toBeNull();
  });

  it("should allow superadmin to approve another knowledge question and email", async () => {
    const another = await KnowledgeQuestion.create({
      question: SEEDED_PICTURE,
      correctOption: "Doge",
      difficulty: 1,
      approved: false,
      createdBy: "basic_user"
    });

    const res = await request
      .put(`/api/questions/approve-knowledge/${another._id}`)
      .set("Cookie", fixtures.superadmin.cookie)
      .send({ difficulty: 4 });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Question approved successfully");

    const updated = await KnowledgeQuestion.findById(another._id).lean();
    expect(updated).toMatchObject({
      approved: true,
      approvedBy: "superadmin",
      difficulty: 4,

      question: SEEDED_PICTURE,
      correctOption: "Doge",
      createdBy: "basic_user"
    });

    const [approval] = mail.to(CONTRIBUTOR_EMAIL);
    expect(approval.html).toContain("Doge");
    expectAttachedPicture(approval);
    expect(approval.html).toContain("<strong>Difficulty:</strong> 4");
  });
});
