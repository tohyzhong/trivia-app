import mongoose from "mongoose";
import { describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import QuestionReport from "../models/QuestionReport.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const storedQuestion = (extra = {}) =>
  ClassicQuestion.create({
    question: "Which one?",
    options: ["a", "b", "c", "d"],
    correctOption: 1,
    explanation: "Because.",
    category: "Community",
    difficulty: 1,
    approved: false,
    ...extra
  });

const countOf = async (question) =>
  (await ClassicQuestion.findById(question._id).lean()).reportCount;

describe("a report or a decision that cannot be stored", () => {
  it("answers 500 and stores neither the report nor the count", async () => {
    const player = await createUser();
    const question = await storedQuestion();
    const transaction = mongoose.connection.transaction.bind(
      mongoose.connection
    );
    // Fails after every write of the report, just before the commit.
    vi.spyOn(mongoose.connection, "transaction").mockImplementationOnce(
      (work) =>
        transaction(async (session) => {
          await work(session);
          throw new Error("db down");
        })
    );

    const res = await request
      .post("/api/question-reports")
      .set("Cookie", player.cookie)
      .send({ questionId: question.id, reason: "Unclear" });

    expect(res.status).toBe(500);
    expect(await QuestionReport.countDocuments()).toBe(0);
    expect(await countOf(question)).toBeUndefined();
  });

  it("keeps the reports when the audit row of a keep cannot be written", async () => {
    const question = await storedQuestion({ reportCount: 2 });
    await QuestionReport.create({
      questionId: question._id,
      reporter: "ann",
      reason: "Unclear"
    });
    vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

    const res = await request
      .put(`/api/question-reports/keep-classic/${question._id}`)
      .set("Cookie", fixtures.admin.cookie);

    expect(res.status).toBe(500);
    expect(await countOf(question)).toBe(2);
    const queue = await request
      .get("/api/questions/fetch-classic?reported=1")
      .set("Cookie", fixtures.admin.cookie);
    expect(queue.body.questions.map((q) => q.reportReasons)).toEqual([
      [{ reason: "Unclear", count: 1 }]
    ]);
  });
});
