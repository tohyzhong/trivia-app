import { beforeEach, describe, it, expect } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import mongoose from "mongoose";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

// Contributor whose questions are approved or rejected; moderation mail goes to this address.
const CONTRIBUTOR_EMAIL = "test@xyz.com";

beforeEach(async () => {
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
});

describe("GET /fetch-classic", () => {
  it("should deny access to normal users", async () => {
    const res = await request
      .get("/api/questions/fetch-classic")
      .set("Cookie", fixtures.basic.cookie);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it.each(["admin", "superadmin"])(
    "should return classic questions and categories for %s",
    async (role) => {
      const res = await request
        .get("/api/questions/fetch-classic")
        .set("Cookie", fixtures[role].cookie);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.questions)).toBe(true);
      expect(Array.isArray(res.body.categories)).toBe(true);
      expect(res.body.categories.length).toBe(2);
      expect(res.body.questions.length).toBe(1);
      expect(res.body.questions[0]).toMatchObject({
        question: "What is the capital of France?",
        options: ["Paris", "London", "Berlin", "Madrid"],
        correctOption: 1,
        explanation: "Paris is the capital of France.",
        category: "Community",
        difficulty: 1,
        approved: false,
        createdBy: "admin_user"
      });
      expect(res.body.categories.sort()).toEqual(["Community", "Math"].sort());
    }
  );
});

describe("GET /fetch-knowledge", () => {
  it("should deny access to normal users", async () => {
    const res = await request
      .get("/api/questions/fetch-knowledge")
      .set("Cookie", fixtures.basic.cookie);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it.each(["admin", "superadmin"])(
    "should return unapproved knowledge questions for %s",
    async (role) => {
      const res = await request
        .get("/api/questions/fetch-knowledge")
        .set("Cookie", fixtures[role].cookie);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.questions)).toBe(true);
      expect(res.body.questions.length).toBe(1);
      expect(res.body.questions[0]).toMatchObject({
        question: "blue.jpg",
        correctOption: "Blue Chinese Man",
        difficulty: 2,
        approved: false,
        createdBy: "admin_user",
        type: "knowledge"
      });
    }
  );
});

describe("GET /search-classic", () => {
  it("should deny access to normal users", async () => {
    const res = await request
      .get("/api/questions/search-classic?searchQuery=2")
      .set("Cookie", fixtures.basic.cookie);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it("should return matching classic questions for admin", async () => {
    const res = await request
      .get("/api/questions/search-classic?searchQuery=2")
      .set("Cookie", fixtures.admin.cookie);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body[0]).toMatchObject({
      question: "What is 2 + 2?",
      options: ["3", "4", "5", "6"],
      correctOption: 2,
      explanation: "2 + 2 equals 4.",
      category: "Math",
      difficulty: 1,
      approved: true,
      createdBy: "superadmin_user",
      type: "classic"
    });
  });

  it("should return matching classic questions for superadmin", async () => {
    const res = await request
      .get("/api/questions/search-classic?searchQuery=admin")
      .set("Cookie", fixtures.superadmin.cookie);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body[0]).toMatchObject({
      question: "What is 2 + 2?",
      options: ["3", "4", "5", "6"],
      correctOption: 2,
      explanation: "2 + 2 equals 4.",
      category: "Math",
      difficulty: 1,
      approved: true,
      createdBy: "superadmin_user",
      type: "classic"
    });
  });
});

describe("GET /search-knowledge", () => {
  it("should deny access to normal users", async () => {
    const res = await request
      .get("/api/questions/search-knowledge?searchQuery=mike")
      .set("Cookie", fixtures.basic.cookie);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it("should return matching knowledge questions for admin", async () => {
    const res = await request
      .get("/api/questions/search-knowledge?searchQuery=mike")
      .set("Cookie", fixtures.admin.cookie);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body[0]).toMatchObject({
      question: "green.jpg",
      correctOption: "Mike Wazowski",
      difficulty: 1,
      approved: true,
      createdBy: "superadmin_user"
    });
  });

  it("should return matching knowledge questions for superadmin", async () => {
    const res = await request
      .get("/api/questions/search-knowledge?searchQuery=admin")
      .set("Cookie", fixtures.superadmin.cookie);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body[0]).toMatchObject({
      question: "green.jpg",
      correctOption: "Mike Wazowski",
      difficulty: 1,
      approved: true,
      createdBy: "superadmin_user"
    });
  });
});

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
    expect(res.text).toBe(
      "Please enter a valid difficulty between 1 and 5 (inclusive)"
    );

    const res2 = await request
      .put(`/api/questions/approve-classic/${classicQuestionId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ category: "Math", difficulty: 0 });

    expect(res2.status).toBe(400);
    expect(res2.text).toBe(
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
    expect(res.text).toBe("Question not found");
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
      question: "https://cdn.example.test/meme.jpg",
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
    expect(res.text).toBe(
      "Please enter a valid difficulty between 1 and 5 (inclusive)"
    );

    const res2 = await request
      .put(`/api/questions/approve-knowledge/${knowledgeQuestionId}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ difficulty: 0 });

    expect(res2.status).toBe(400);
    expect(res2.text).toBe(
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
    expect(res.text).toBe("Question not found");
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

      question: "https://cdn.example.test/meme.jpg",
      correctOption: "Success Kid",
      createdBy: "basic_user"
    });

    const [approval] = mail.to(CONTRIBUTOR_EMAIL);
    expect(approval.html).toContain("Success Kid");
    expect(approval.html).toContain("https://cdn.example.test/meme.jpg");
    expect(approval.html).toContain("<strong>Difficulty:</strong> 2");
  });

  it("should allow superadmin to approve another knowledge question and email", async () => {
    const another = await KnowledgeQuestion.create({
      question: "https://cdn.example.test/doge.jpg",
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

      question: "https://cdn.example.test/doge.jpg",
      correctOption: "Doge",
      createdBy: "basic_user"
    });

    const [approval] = mail.to(CONTRIBUTOR_EMAIL);
    expect(approval.html).toContain("Doge");
    expect(approval.html).toContain("https://cdn.example.test/doge.jpg");
    expect(approval.html).toContain("<strong>Difficulty:</strong> 4");
  });
});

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
    expect(res.body.message).toBe("Invalid input data");
  });

  it("should submit a valid question", async () => {
    const payload = {
      question: "What is a country?",
      options: ["Berlin", "France", "Madrid", "Rome"],
      correctOption: 2,
      explanation: "The rest are cities.",
      category: "Geography",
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
        question: "meme123.jpg",
        answer: "Meme123"
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Invalid input data");
  });

  it("should submit a valid knowledge question", async () => {
    const payload = {
      question: "meme123.jpg",
      answer: "Meme123",
      difficulty: 1,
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
