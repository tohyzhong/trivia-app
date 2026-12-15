import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

const fields = {
  question: "What is 1 + 1?",
  options: ["1", "2", "3", "4"],
  correctOption: 2,
  explanation: "Because.",
  category: "Math",
  difficulty: 2
};

const stored = (approved) => ClassicQuestion.create({ ...fields, approved });

const put = (route, { _id }, body) =>
  request
    .put(`/api/questions/${route}-classic/${_id}`)
    .set("Cookie", fixtures.admin.cookie)
    .send(body);

const rowsOf = (action) => AuditLog.find({ action }).lean();

afterEach(() => vi.restoreAllMocks());

describe("the audit rows of question moderation", () => {
  it("writes no second row for an approval that is refused", async () => {
    const question = await stored(false);
    const approval = { category: "Math", difficulty: 2 };
    await put("approve", question, approval);

    const again = await put("approve", question, approval);

    expect(again.status).toBe(409);
    expect(await rowsOf("question_approve")).toHaveLength(1);
  });

  it("names every changed field of an edit", async () => {
    const question = await stored(true);

    await put("update", question, {
      ...fields,
      explanation: "Addition.",
      difficulty: 3
    });

    const [row] = await rowsOf("question_update");
    const named = row.detail.replace("changed ", "").split(", ");
    expect(named.sort()).toEqual(["difficulty", "explanation"]);
  });

  it("leaves the question unchanged when the row of its edit cannot be written", async () => {
    const question = await stored(true);
    vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

    const res = await put("update", question, { ...fields, difficulty: 3 });

    expect(res.status).toBe(500);
    expect((await ClassicQuestion.findById(question._id)).difficulty).toBe(2);
  });

  it("writes no row for an edit of a question deleted while it was being edited", async () => {
    const question = await stored(true);
    const transaction = mongoose.connection.transaction.bind(
      mongoose.connection
    );
    vi.spyOn(mongoose.connection, "transaction").mockImplementationOnce(
      async (work) => {
        await ClassicQuestion.deleteOne({ _id: question._id });
        return transaction(work);
      }
    );

    const res = await put("update", question, { ...fields, difficulty: 3 });

    expect(res.status).toBe(404);
    expect(await rowsOf("question_update")).toHaveLength(0);
  });
});
