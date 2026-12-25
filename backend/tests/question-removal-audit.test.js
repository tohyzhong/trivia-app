import { afterEach, describe, expect, it, vi } from "vitest";
import { removeQuestion } from "../game/questionBank.js";
import AuditLog from "../models/AuditLog.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import QuestionReport from "../models/QuestionReport.js";

const req = { id: "req-1", user: { username: "mod", role: "admin" } };

afterEach(() => vi.restoreAllMocks());

const storedQuestion = () =>
  ClassicQuestion.create({
    question: "Which one?",
    options: ["A", "B", "C", "D"],
    correctOption: 1,
    explanation: "Because.",
    category: "Art",
    difficulty: 1
  });

const reported = (questionId) =>
  QuestionReport.create({ questionId, reporter: "ann", reason: "Unclear" });

const remove = (_id) =>
  removeQuestion("classic", { _id }, req, {
    action: "question_delete",
    target: `classic:${_id}`
  });

describe("removeQuestion and its audit row", () => {
  it("leaves the question in the bank when the row cannot be written", async () => {
    const { _id } = await storedQuestion();
    vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

    await expect(remove(_id)).rejects.toThrow("db down");

    const stored = await ClassicQuestion.findById(_id).lean();
    expect(stored).not.toBeNull();
    expect(stored.retired).not.toBe(true);
  });

  it("takes the question's reports with it, and no other question's", async () => {
    const [{ _id }, other] = [await storedQuestion(), await storedQuestion()];
    await reported(_id);
    await reported(other._id);

    await remove(_id);

    const left = await QuestionReport.find().lean();
    expect(left.map((r) => r.questionId)).toEqual([other._id]);
  });

  it("keeps the reports when the row cannot be written", async () => {
    const { _id } = await storedQuestion();
    await reported(_id);
    vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

    await expect(remove(_id)).rejects.toThrow("db down");

    expect(await QuestionReport.countDocuments()).toBe(1);
  });

  it("writes no row when there is no such question to take", async () => {
    const { _id } = await storedQuestion();
    await remove(_id);

    expect(await remove(_id)).toBeNull();

    expect(await AuditLog.countDocuments()).toBe(1);
  });
});
