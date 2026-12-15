import { afterEach, describe, expect, it, vi } from "vitest";
import AnswerName from "../models/AnswerName.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { mailer } from "../utils/mail.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const classicDoc = (extra = {}) => ({
  question: "What is 1 + 1?",
  options: ["1", "2", "3", "4"],
  correctOption: 2,
  explanation: "Because.",
  category: "Math",
  difficulty: 2,
  approved: false,
  ...extra
});

const memeDoc = (answer, extra = {}) => ({
  question: "https://cdn.example.test/meme.jpg",
  correctOption: answer,
  difficulty: 1,
  approved: false,
  ...extra
});

const admin = (method, path) =>
  request[method](path).set("Cookie", fixtures.admin.cookie);

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.RATE_LIMIT_FACTOR;
});

describe("what a moderator is told after a moderation", () => {
  it("reports mailSent true when the question has no contributor, and sends no mail", async () => {
    const stored = await ClassicQuestion.create(classicDoc());

    const res = await admin(
      "put",
      `/api/questions/approve-classic/${stored._id}`
    ).send({ category: "Math", difficulty: 2 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      message: "Question approved successfully",
      mailSent: true
    });
    expect(mail.sent).toHaveLength(0);
  });

  it("holds the mail to a contributor back once the day's optional mail is used up, and says so", async () => {
    process.env.RATE_LIMIT_FACTOR = "0.01";
    await createUser({ username: "author", email: "author@example.test" });
    const stored = await ClassicQuestion.create(
      classicDoc({ createdBy: "author" })
    );
    for (let i = 0; i < 4; i++)
      await mailer.sendMail({
        to: `fill${i}@example.test`,
        subject: "s",
        html: "<p>x</p>"
      });
    mail.reset();

    const res = await admin(
      "put",
      `/api/questions/approve-classic/${stored._id}`
    ).send({ category: "Math", difficulty: 2 });

    expect(res.status).toBe(200);
    expect(res.body.mailSent).toBe(false);
    expect(mail.to("author@example.test")).toHaveLength(0);
    expect((await ClassicQuestion.findById(stored._id).lean()).approved).toBe(
      true
    );
  });

  it("refuses an approval of a question that was moderated already with 409 and says why", async () => {
    const stored = await ClassicQuestion.create(classicDoc({ approved: true }));

    const res = await admin(
      "put",
      `/api/questions/approve-classic/${stored._id}`
    ).send({ category: "Math", difficulty: 2 });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      message: "This question was already moderated."
    });
  });

  it("says the question was updated, and mails the contributor the edit", async () => {
    await createUser({ username: "author", email: "author@example.test" });
    const stored = await ClassicQuestion.create(
      classicDoc({ createdBy: "author" })
    );

    const res = await admin(
      "put",
      `/api/questions/update-classic/${stored._id}`
    ).send({
      question: "What is 2 + 2?",
      options: ["1", "2", "3", "4"],
      correctOption: 4,
      explanation: "Because.",
      category: "Math",
      difficulty: 2
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      message: "Question updated successfully",
      mailSent: true
    });
    expect(mail.to("author@example.test")).toHaveLength(1);
  });
});

describe("deleting a question", () => {
  const remove = (type, id, body = { reason: "Off topic for the game." }) =>
    admin("delete", `/api/questions/delete-${type}/${id}`).send(body);

  it("tells the contributor with the question and the reason, and says the question was deleted", async () => {
    await createUser({ username: "author", email: "author@example.test" });
    const stored = await ClassicQuestion.create(
      classicDoc({ approved: true, createdBy: "author" })
    );

    const res = await remove("classic", stored._id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      message: "Question deleted successfully.",
      mailSent: true
    });
    const [sent, ...others] = mail.to("author@example.test");
    expect(others).toHaveLength(0);
    expect(sent.subject).toBe("[The Rizz Quiz] Your question was deleted");
    expect(sent.html).toContain("What is 1 + 1?");
    expect(sent.html).toContain("Off topic for the game.");
  });

  it("answers 404 with a message for a question that is not there", async () => {
    const res = await remove("classic", "000000000000000000009999");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Question not found." });
  });

  it("leaves the answer names alone when the deleted question was never live", async () => {
    await KnowledgeQuestion.create(memeDoc("Paris", { approved: true }));
    const waiting = await KnowledgeQuestion.create(memeDoc("Paris"));
    await AnswerName.create({ name: "Paris", norm: "paris", count: 1 });

    const res = await remove("knowledge", waiting._id);

    expect(res.status).toBe(200);
    expect((await AnswerName.findOne({ norm: "paris" }).lean())?.count).toBe(1);
  });
});

describe("editing a question that goes away", () => {
  it("answers 404 with a message for a question that is not there", async () => {
    const res = await admin(
      "put",
      "/api/questions/update-classic/000000000000000000009999"
    ).send({});

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Question not found." });
  });

  it("answers 404 with a message when the question is deleted between the check and the write", async () => {
    const stored = await ClassicQuestion.create(classicDoc({ approved: true }));
    const write = ClassicQuestion.findOneAndUpdate.bind(ClassicQuestion);
    vi.spyOn(ClassicQuestion, "findOneAndUpdate").mockImplementation(
      (...args) => ({
        lean: async () => {
          await ClassicQuestion.deleteOne({ _id: stored._id });
          return write(...args).lean();
        }
      })
    );

    const res = await admin(
      "put",
      `/api/questions/update-classic/${stored._id}`
    ).send({
      question: "What is 2 + 2?",
      options: ["1", "2", "3", "4"],
      correctOption: 4,
      explanation: "Because.",
      category: "Math",
      difficulty: 2
    });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Question not found." });
  });
});

describe("the moderation queue", () => {
  it("marks each classic question as classic", async () => {
    await ClassicQuestion.create(classicDoc());

    const res = await admin("get", "/api/questions/fetch-classic");

    expect(res.status).toBe(200);
    expect(res.body.questions).toHaveLength(1);
    expect(res.body.questions[0].type).toBe("classic");
  });

  it.each([
    ["classic", ClassicQuestion, "distinct"],
    ["knowledge", KnowledgeQuestion, "countDocuments"]
  ])(
    "answers 500 with a message when the %s queue cannot be read",
    async (type, Model, method) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(Model, method).mockRejectedValue(new Error("read failed"));

      const res = await admin("get", `/api/questions/fetch-${type}`);

      expect(res.status).toBe(500);
      expect(res.text).toBe("An error occurred while fetching questions.");
    }
  );
});
