import { beforeEach, describe, it, expect } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import mongoose from "mongoose";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";
import { CONTRIBUTOR_EMAIL, seedQuestions } from "./helpers/questionSeed.js";

beforeEach(seedQuestions);

describe("DELETE /reject-classic/:questionId", () => {
  let classicQuestionId;

  beforeEach(async () => {
    const created = await ClassicQuestion.create({
      question: "What is 3+3?",
      options: ["3", "4", "5", "6"],
      correctOption: 4,
      explanation: "3+3=6",
      category: "Math",
      difficulty: 1,
      approved: false,
      createdBy: "basic_user"
    });
    classicQuestionId = created._id.toString();
  });

  it("should deny access to normal users", async () => {
    const res = await request
      .delete(`/api/questions/reject-classic/${classicQuestionId}`)
      .set("Cookie", fixtures.basic.cookie)
      .send({ reason: "Not a good question" });

    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it("should return 404 if question not found", async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const res = await request
      .delete(`/api/questions/reject-classic/${fakeId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ reason: "Invalid content" });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Question not found.");
  });

  it("should reject and delete the question, sending email with reason (admin)", async () => {
    const res = await request
      .delete(`/api/questions/reject-classic/${classicQuestionId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ reason: "Too easy" });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Question rejected and deleted.");

    const deleted = await ClassicQuestion.findById(classicQuestionId);
    expect(deleted).toBeNull();

    const [rejection] = mail.to(CONTRIBUTOR_EMAIL);
    expect(rejection.html).toContain("Too easy");
    expect(rejection.html).toContain("What is 3+3?");
  });

  it("should reject and delete the question without reason in email (superadmin)", async () => {
    const created = await ClassicQuestion.create({
      question: "What is 5+5?",
      options: ["9", "10", "11", "12"],
      correctOption: 1,
      explanation: "5+5=10",
      category: "Math",
      difficulty: 1,
      approved: false,
      createdBy: "basic_user"
    });
    const questionId = created._id.toString();

    const res = await request
      .delete(`/api/questions/reject-classic/${questionId}`)
      .set("Cookie", fixtures.superadmin.cookie)
      .send({ reason: "" });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Question rejected and deleted.");

    const deleted = await ClassicQuestion.findById(questionId);
    expect(deleted).toBeNull();

    const [rejection] = mail.to(CONTRIBUTOR_EMAIL);
    expect(rejection.html).toContain("What is 5+5?");
    expect(rejection.html).not.toContain("Reason:");
  });
});

describe("DELETE /reject-knowledge/:questionId", () => {
  let knowledgeQuestionId;

  beforeEach(async () => {
    const created = await KnowledgeQuestion.create({
      question: "meme1.jpg",
      correctOption: "Sigma",
      createdBy: "basic_user",
      approved: false,
      type: "knowledge",
      difficulty: 3
    });
    knowledgeQuestionId = created._id.toString();
  });

  it("should deny access to normal users", async () => {
    const res = await request
      .delete(`/api/questions/reject-knowledge/${knowledgeQuestionId}`)
      .set("Cookie", fixtures.basic.cookie)
      .send({ reason: "Not a good meme" });

    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it("should return 404 if question not found", async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const res = await request
      .delete(`/api/questions/reject-knowledge/${fakeId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ reason: "Invalid meme" });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Question not found.");
  });

  it("should reject and delete the question, sending email with reason (admin)", async () => {
    const res = await request
      .delete(`/api/questions/reject-knowledge/${knowledgeQuestionId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ reason: "Inappropriate meme" });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Question rejected and deleted.");

    const deleted = await KnowledgeQuestion.findById(knowledgeQuestionId);
    expect(deleted).toBeNull();

    const [rejection] = mail.to(CONTRIBUTOR_EMAIL);
    expect(rejection.html).toContain("Inappropriate meme");
    expect(rejection.html).toContain("Sigma");
  });

  it("should reject and delete the question without reason in email (superadmin)", async () => {
    const created = await KnowledgeQuestion.create({
      question: "meme2.jpg",
      correctOption: "Chad",
      createdBy: "basic_user",
      approved: false,
      type: "knowledge",
      difficulty: 1
    });
    const questionId = created._id.toString();

    const res = await request
      .delete(`/api/questions/reject-knowledge/${questionId}`)
      .set("Cookie", fixtures.superadmin.cookie)
      .send({ reason: "" });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Question rejected and deleted.");

    const deleted = await KnowledgeQuestion.findById(questionId);
    expect(deleted).toBeNull();

    const [rejection] = mail.to(CONTRIBUTOR_EMAIL);
    expect(rejection.html).toContain("Chad");
    expect(rejection.html).not.toContain("Reason:");
  });
});
