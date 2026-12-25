import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { SEEDED_PICTURE as IMAGE, storedPicture } from "./helpers/pictures.js";
import { concurrently } from "./helpers/concurrently.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

beforeEach(() => storedPicture());
const MODELS = { classic: ClassicQuestion, knowledge: KnowledgeQuestion };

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

const classicBody = (extra = {}) => ({
  question: "Which planet is red?",
  options: ["Venus", "Mars", "Earth", "Saturn"],
  correctOption: 2,
  explanation: "Iron oxide.",
  category: "Community",
  difficulty: 2,
  approved: false,
  ...extra
});

const as = (method, path, cookie) =>
  request[method](path).set("Cookie", cookie);
const admin = (method, path) => as(method, path, fixtures.admin.cookie);
const submit = (body) =>
  as("post", "/api/questions/request", fixtures.basic.cookie).send(body);
const submitKnowledge = (body) =>
  as("post", "/api/questions/requestknowledge", fixtures.basic.cookie).send(
    body
  );

describe("classic question content", () => {
  const edit = (id, extra) =>
    admin("put", `/api/questions/update-classic/${id}`).send({
      question: "What is 1 + 1?",
      options: ["1", "2", "3", "4"],
      correctOption: 2,
      explanation: "Because.",
      category: "Math",
      difficulty: 2,
      ...extra
    });

  it.each([
    ["a correct option outside 1-4", { correctOption: 9 }],
    ["a correct option that is not a whole number", { correctOption: 1.5 }],
    ["three options", { options: ["1", "2", "3"] }],
    ["a blank option", { options: ["1", " ", "3", "4"] }],
    ["a blank question", { question: "   " }],
    ["a blank explanation", { explanation: " " }],
    ["a difficulty of 6", { difficulty: 6 }],
    ["a category with a reserved name", { category: "__proto__" }],
    ["a category with a control character", { category: "Ma\u001fth" }],
    ["a category with a delete character", { category: "Ma\u007fth" }],
    ["a missing category", { category: undefined }],
    ["a question over the length cap", { question: "x".repeat(400) }],
    ["an explanation over the length cap", { explanation: "x".repeat(600) }]
  ])("an edit with %s gets 400 and changes nothing", async (_, extra) => {
    const stored = await ClassicQuestion.create(classicDoc());

    const res = await edit(stored._id, extra);

    expect(res.status).toBe(400);
    expect(typeof res.body.message).toBe("string");
    expect(await ClassicQuestion.findById(stored._id).lean()).toMatchObject(
      classicDoc()
    );
  });

  it("an edit saves the explanation and the other fields as sent", async () => {
    const stored = await ClassicQuestion.create(classicDoc());

    const res = await edit(stored._id, {
      explanation: "NEW EXPLANATION",
      correctOption: 3
    });

    expect(res.status).toBe(200);
    expect(await ClassicQuestion.findById(stored._id).lean()).toMatchObject({
      explanation: "NEW EXPLANATION",
      correctOption: 3
    });
  });

  it("an edit ignores the fields of the stored document the dashboard sends back", async () => {
    const stored = await ClassicQuestion.create(
      classicDoc({ createdBy: "author" })
    );

    const res = await edit(stored._id, {
      _id: stored._id,
      approved: true,
      type: "classic",
      createdBy: "someone"
    });

    expect(res.status).toBe(200);
    expect(await ClassicQuestion.findById(stored._id).lean()).toMatchObject({
      approved: false,
      createdBy: "author"
    });
  });
});

describe("classic question approval content", () => {
  it.each([
    ["a difficulty of 9", { category: "Math", difficulty: 9 }],
    ["no category", { difficulty: 2 }],
    ["a blank category", { category: "  ", difficulty: 2 }]
  ])("approving with %s gets 400 and approves nothing", async (_, body) => {
    const stored = await ClassicQuestion.create(classicDoc());

    const res = await admin(
      "put",
      `/api/questions/approve-classic/${stored._id}`
    ).send(body);

    expect(res.status).toBe(400);
    expect((await ClassicQuestion.findById(stored._id)).approved).toBe(false);
  });
});

describe("submitted question content", () => {
  it.each([
    ["a category other than Community", { category: "PwnCat" }],
    ["a whitespace option", { options: ["a", " ", "c", "d"] }],
    ["a correct option of 5", { correctOption: 5 }],
    ["a question over the length cap", { question: "a ".repeat(2000) }],
    ["an explanation over the length cap", { explanation: "x".repeat(600) }]
  ])("a classic submission with %s gets 400", async (_, extra) => {
    const res = await submit(classicBody(extra));

    expect(res.status).toBe(400);
    expect(await ClassicQuestion.countDocuments({ approved: false })).toBe(0);
  });

  it("stores a classic submission trimmed", async () => {
    const res = await submit(
      classicBody({ question: "  Which planet?  ", explanation: " Rust. " })
    );

    expect(res.status).toBe(201);
    const stored = await ClassicQuestion.findOne({ approved: false });
    expect(stored.question).toBe(
      `[Contributed by ${fixtures.basic.username}] Which planet?`
    );
    expect(stored.explanation).toBe("Rust.");
  });

  it("accepts the longest allowed question without the duplicate check failing", async () => {
    const res = await submit(
      classicBody({ question: "a ".repeat(150).trim() })
    );

    expect(res.status).toBe(201);
  });

  it.each([
    ["no answer", { question: IMAGE, difficulty: 2 }],
    ["a blank answer", { question: IMAGE, answer: "   ", difficulty: 2 }],
    ["a numeric answer", { question: IMAGE, answer: 5, difficulty: 2 }],
    ["an http image", { question: "http://x.test/a.jpg", answer: "A" }],
    ["a bare file name", { question: "meme.jpg", answer: "A" }],
    ["a script address", { question: "javascript:alert(1)", answer: "A" }],
    [
      "an address with a password",
      { question: "https://u:p@x.test/a.jpg", answer: "A" }
    ],
    ["difficulty 0", { question: IMAGE, answer: "A", difficulty: 0 }]
  ])("a knowledge submission with %s gets 400, not 500", async (_, body) => {
    const res = await submitKnowledge({ difficulty: 2, ...body });

    expect(res.status).toBe(400);
    expect(await KnowledgeQuestion.countDocuments({})).toBe(0);
  });

  it("stores a knowledge answer trimmed", async () => {
    const res = await submitKnowledge({
      question: IMAGE,
      answer: "  Sigma  ",
      difficulty: 2
    });

    expect(res.status).toBe(201);
    expect((await KnowledgeQuestion.findOne({})).correctOption).toBe("Sigma");
  });
});

describe("a question id that is not an id", () => {
  const edits = {
    classic: { ...classicDoc(), category: "Math" },
    knowledge: { question: IMAGE, correctOption: "Sigma", difficulty: 2 }
  };
  const routes = ["classic", "knowledge"].flatMap((type) => [
    ["put", `approve-${type}`, { difficulty: 2, category: "Math" }],
    ["delete", `reject-${type}`, { reason: "no" }],
    ["delete", `delete-${type}`, { reason: "no" }],
    ["put", `update-${type}`, edits[type]]
  ]);

  it.each(routes)(
    "%s /%s/abc gets 400, not 500",
    async (method, path, body) => {
      const res = await admin(method, `/api/questions/${path}/abc`).send(body);

      expect(res.status).toBe(400);
    }
  );

  it("an unknown question type still gets 400", async () => {
    const res = await admin(
      "delete",
      `/api/questions/delete-other/${new mongoose.Types.ObjectId()}`
    ).send({});

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Invalid question type.");
  });
});

// A waiting question of `type` by the contributor "author", and the moderation calls on it.
const moderation = (type) => ({
  Model: MODELS[type],
  doc: (extra = {}) =>
    type === "classic"
      ? classicDoc({ createdBy: "author", ...extra })
      : {
          question: IMAGE,
          correctOption: "Sigma",
          difficulty: 1,
          approved: false,
          createdBy: "author",
          ...extra
        },
  approve: (id) =>
    admin("put", `/api/questions/approve-${type}/${id}`).send({
      category: "Math",
      difficulty: 3
    }),
  reject: (id) =>
    admin("delete", `/api/questions/reject-${type}/${id}`).send({
      reason: "no"
    })
});

describe.each(["classic", "knowledge"])("%s moderation state", (type) => {
  const { Model, doc, approve, reject } = moderation(type);

  it("approving twice mails once and the second answer is 409", async () => {
    await createUser({ username: "author", email: "author@example.com" });
    const stored = await Model.create(doc());

    const first = await approve(stored._id);
    const second = await approve(stored._id);

    expect([first.status, second.status]).toEqual([200, 409]);
    expect(typeof second.body.message).toBe("string");
    expect(mail.to("author@example.com")).toHaveLength(1);
  });

  it("two approvals at once mail once", async () => {
    await createUser({ username: "author", email: "author@example.com" });
    const stored = await Model.create(doc());

    const responses = await concurrently(2, () => approve(stored._id));

    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(mail.to("author@example.com")).toHaveLength(1);
  });

  it("rejecting an approved question gets 409 and keeps it", async () => {
    await createUser({ username: "author", email: "author@example.com" });
    const stored = await Model.create(doc({ approved: true }));

    const res = await reject(stored._id);

    expect(res.status).toBe(409);
    expect(await Model.findById(stored._id)).not.toBeNull();
    expect(mail.to("author@example.com")).toHaveLength(0);
  });

  it("approving a rejected question gets 404", async () => {
    const stored = await Model.create(doc());
    await reject(stored._id);

    expect((await approve(stored._id)).status).toBe(404);
  });
});

describe.each(["classic", "knowledge"])("%s moderation races", (type) => {
  const { Model, doc, approve, reject } = moderation(type);

  it("rejecting twice at once deletes once and mails once", async () => {
    await createUser({ username: "author", email: "author@example.com" });
    const stored = await Model.create(doc());

    const responses = await concurrently(2, () => reject(stored._id));

    expect(responses.map((r) => r.status).sort()).toEqual([200, 404]);
    expect(mail.to("author@example.com")).toHaveLength(1);
  });

  it("deleting a question that is already gone gets 404", async () => {
    const id = new mongoose.Types.ObjectId();

    const res = await admin(
      "delete",
      `/api/questions/delete-${type}/${id}`
    ).send({});

    expect(res.status).toBe(404);
  });

  it("approving frees the contributor's waiting slot", async () => {
    await createUser({ username: "author", email: "author@example.com" });
    const stored = await Model.create(doc({ submissionSlot: 0 }));

    await approve(stored._id);

    expect(
      await Model.create(doc({ question: `${IMAGE}?2`, submissionSlot: 0 }))
    ).toBeTruthy();
  });
});

describe("admin search", () => {
  const search = (type, query) =>
    admin("get", `/api/questions/search-${type}`).query(query);

  it("finds a question by text with punctuation", async () => {
    await ClassicQuestion.create(
      classicDoc({ question: "Is C++ fast?", approved: true })
    );
    await ClassicQuestion.create(
      classicDoc({ question: "Is C fast?", approved: true })
    );

    const res = await search("classic", { searchQuery: "c++" });

    expect(res.status).toBe(200);
    expect(res.body.map((q) => q.question)).toEqual(["Is C++ fast?"]);
  });

  it("pages the matches in a stable order", async () => {
    await ClassicQuestion.insertMany(
      Array.from({ length: 55 }, (_, i) =>
        classicDoc({
          question: `Paged ${String(i).padStart(2, "0")}`,
          approved: true
        })
      )
    );

    const first = await search("classic", { searchQuery: "Paged" });
    const second = await search("classic", { searchQuery: "Paged", page: "2" });

    expect(first.body).toHaveLength(50);
    expect(second.body.map((q) => q.question)).toEqual([
      "Paged 50",
      "Paged 51",
      "Paged 52",
      "Paged 53",
      "Paged 54"
    ]);
    expect(first.body[0].question).toBe("Paged 00");
  });

  it("refuses a page that is not a number", async () => {
    const res = await search("knowledge", { searchQuery: "a", page: "0" });

    expect(res.status).toBe(400);
  });

  it("searches knowledge answers with punctuation", async () => {
    await KnowledgeQuestion.create({
      question: IMAGE,
      correctOption: "C++ Guy",
      difficulty: 1,
      approved: true
    });

    const res = await search("knowledge", { searchQuery: "c++" });

    expect(res.body.map((q) => q.correctOption)).toEqual(["C++ Guy"]);
  });
});
