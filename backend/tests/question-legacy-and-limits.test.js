import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import User from "../models/User.js";
import { SEEDED_PICTURE, storedPicture } from "./helpers/pictures.js";
import { mail } from "./helpers/fakes.js";
import { RIGHTS } from "./helpers/rights.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

beforeEach(() => storedPicture());

const IMAGE = SEEDED_PICTURE;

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

const classicEdit = (extra = {}) => ({
  question: "What is 1 + 1?",
  options: ["1", "2", "3", "4"],
  correctOption: 2,
  explanation: "Because.",
  category: "Math",
  difficulty: 2,
  ...extra
});

const as = (method, path, cookie) =>
  request[method](path).set("Cookie", cookie);
const admin = (method, path) => as(method, path, fixtures.admin.cookie);
const submit = (body) =>
  as("post", "/api/questions/request", fixtures.basic.cookie).send(body);
const submitKnowledge = (body) =>
  as("post", "/api/questions/requestknowledge", fixtures.basic.cookie).send({
    rights: RIGHTS,
    ...body
  });
const classicRequest = (extra = {}) => ({
  question: "Which planet is red?",
  options: ["Venus", "Mars", "Earth", "Saturn"],
  correctOption: 2,
  explanation: "Iron oxide.",
  category: "Community",
  difficulty: 2,
  ...extra
});

describe("categories an admin files a question under", () => {
  it.each(["Science: Nature", "Pop Culture & TV", "Café"])(
    "approves into %s",
    async (category) => {
      const stored = await ClassicQuestion.create(classicDoc());

      const res = await admin(
        "put",
        `/api/questions/approve-classic/${stored._id}`
      ).send({ category, difficulty: 2 });

      expect(res.status).toBe(200);
      expect((await ClassicQuestion.findById(stored._id)).category).toBe(
        category
      );
    }
  );

  it("an edit keeps a stored category such as Science: Nature", async () => {
    const stored = await ClassicQuestion.create(
      classicDoc({ category: "Science: Nature" })
    );

    const res = await admin(
      "put",
      `/api/questions/update-classic/${stored._id}`
    ).send(classicEdit({ category: "Science: Nature", difficulty: 3 }));

    expect(res.status).toBe(200);
  });

  it.each([
    ["a dot", "a.b"],
    ["a leading dollar sign", "$x"],
    ["a null character", "a\0b"],
    ["a control character", "a\nb"],
    ["a reserved name", "__proto__"],
    ["a reserved name", "constructor"],
    ["a reserved name", "prototype"],
    ["more than 40 characters", "c".repeat(41)],
    ["only spaces", "   "]
  ])("refuses a category with %s", async (_, category) => {
    const stored = await ClassicQuestion.create(classicDoc());

    const res = await admin(
      "put",
      `/api/questions/approve-classic/${stored._id}`
    ).send({ category, difficulty: 2 });

    expect(res.status).toBe(400);
    expect((await ClassicQuestion.findById(stored._id)).approved).toBe(false);
  });
});

const legacyKnowledge = (extra = {}) => ({
  question: "/img/a.png",
  correctOption: "Sigma",
  difficulty: 1,
  approved: true,
  ...extra
});
const editKnowledge = (id, extra) =>
  admin("put", `/api/questions/update-knowledge/${id}`).send({
    question: "/img/a.png",
    correctOption: "Sigma",
    difficulty: 2,
    ...extra
  });

describe("an edit of a question stored before today's rules", () => {
  it("accepts the stored image sent back unchanged", async () => {
    const stored = await KnowledgeQuestion.create(legacyKnowledge());

    const res = await editKnowledge(stored._id);

    expect(res.status).toBe(200);
    expect(await KnowledgeQuestion.findById(stored._id).lean()).toMatchObject({
      question: "/img/a.png",
      difficulty: 2
    });
  });

  it("answers 200 when nothing differs from what is stored", async () => {
    const stored = await KnowledgeQuestion.create(
      legacyKnowledge({ difficulty: 2 })
    );

    const res = await editKnowledge(stored._id);

    expect(res.status).toBe(200);
  });

  it("refuses a changed image that is not an uploaded picture", async () => {
    const stored = await KnowledgeQuestion.create(legacyKnowledge());

    const res = await editKnowledge(stored._id, { question: "/img/b.png" });

    expect(res.status).toBe(400);
    expect((await KnowledgeQuestion.findById(stored._id)).question).toBe(
      "/img/a.png"
    );
  });

  it("accepts stored classic text over today's cap sent back unchanged, not a longer one", async () => {
    const long = "q".repeat(420);
    const stored = await ClassicQuestion.create(classicDoc({ question: long }));
    const put = (extra) =>
      admin("put", `/api/questions/update-classic/${stored._id}`).send(
        classicEdit({ question: long, ...extra })
      );

    expect((await put({ difficulty: 3 })).status).toBe(200);
    expect((await put({ question: `${long}q` })).status).toBe(400);
  });
});

describe("a saved edit", () => {
  it("saves a knowledge edit and answers 404 for a question that is gone", async () => {
    const stored = await KnowledgeQuestion.create(
      legacyKnowledge({ question: IMAGE })
    );

    const saved = await editKnowledge(stored._id, {
      question: IMAGE,
      correctOption: "Mike"
    });
    const gone = await editKnowledge(new mongoose.Types.ObjectId(), {
      question: IMAGE
    });

    expect(saved.status).toBe(200);
    expect((await KnowledgeQuestion.findById(stored._id)).correctOption).toBe(
      "Mike"
    );
    expect(gone.status).toBe(404);
  });

  it("mails the contributor that the question was edited", async () => {
    await createUser({ username: "author", email: "author@example.com" });
    const stored = await ClassicQuestion.create(
      classicDoc({ createdBy: "author" })
    );

    await admin("put", `/api/questions/update-classic/${stored._id}`).send(
      classicEdit({ question: "What is 2 + 2?", correctOption: 3 })
    );

    const [edited] = mail.to("author@example.com");
    expect(edited.subject).toContain("edited by an admin");
    expect(edited.html).toContain("What is 2 + 2?");
  });
});

describe("approval of questions without a waiting state", () => {
  it.each([
    [
      "classic",
      ClassicQuestion,
      Object.fromEntries(
        Object.entries(classicDoc()).filter(([key]) => key !== "approved")
      )
    ],
    [
      "knowledge",
      KnowledgeQuestion,
      { question: IMAGE, correctOption: "Sigma", difficulty: 1 }
    ]
  ])(
    "a %s row with no approved field answers 409 and stays as it was",
    async (type, Model, doc) => {
      const { insertedId } = await Model.collection.insertOne(doc);

      const res = await admin(
        "put",
        `/api/questions/approve-${type}/${insertedId}`
      ).send({ category: "Math", difficulty: 3 });

      expect(res.status).toBe(409);
      expect(await Model.collection.findOne({ _id: insertedId })).toEqual(doc);
    }
  );

  it("a knowledge approval ignores a null category", async () => {
    const stored = await KnowledgeQuestion.create({
      question: IMAGE,
      correctOption: "Sigma",
      difficulty: 1,
      approved: false
    });

    const res = await admin(
      "put",
      `/api/questions/approve-knowledge/${stored._id}`
    ).send({ category: null, difficulty: 3 });

    expect(res.status).toBe(200);
    expect(await KnowledgeQuestion.findById(stored._id).lean()).toMatchObject({
      approved: true,
      difficulty: 3
    });
  });
});

describe("text limits", () => {
  it.each([
    [300, 201],
    [301, 400]
  ])("a submitted question of %i characters gets %i", async (size, status) => {
    const res = await submit(classicRequest({ question: "q".repeat(size) }));

    expect(res.status).toBe(status);
  });

  it.each([
    [350, 200],
    [351, 400]
  ])("an edited question of %i characters gets %i", async (size, status) => {
    const stored = await ClassicQuestion.create(classicDoc());

    const res = await admin(
      "put",
      `/api/questions/update-classic/${stored._id}`
    ).send(classicEdit({ question: "q".repeat(size) }));

    expect(res.status).toBe(status);
  });

  it("measures the cap after compatibility characters expand", async () => {
    // Each of these expands to 18 characters, 1800 in all: the duplicate check's pattern is built from that.
    const res = await submit(classicRequest({ question: "ﷺ".repeat(100) }));

    expect(res.status).toBe(400);
    expect(await ClassicQuestion.countDocuments({})).toBe(0);
  });

  it("accepts expanding characters that stay within the cap", async () => {
    const res = await submit(classicRequest({ question: "ﷺ".repeat(16) }));

    expect(res.status).toBe(201);
  });
});

describe("a null character", () => {
  it.each([
    ["the question", { question: "a\0b" }],
    ["an option", { options: ["a", "b\0", "c", "d"] }],
    ["the explanation", { explanation: "why\0" }]
  ])("in %s of a submission gets 400", async (_, extra) => {
    const res = await submit(classicRequest(extra));

    expect(res.status).toBe(400);
  });

  it("in the text of an edit gets 400", async () => {
    const stored = await ClassicQuestion.create(classicDoc());

    const res = await admin(
      "put",
      `/api/questions/update-classic/${stored._id}`
    ).send(classicEdit({ question: "a\0b" }));

    expect(res.status).toBe(400);
  });

  it("in the image address of a knowledge submission gets 400", async () => {
    const res = await submitKnowledge({
      question: `${IMAGE}\0`,
      answer: "A",
      difficulty: 1
    });

    expect(res.status).toBe(400);
  });

  it.each(["classic", "knowledge"])(
    "in the %s admin search gets 400, not 500",
    async (type) => {
      const res = await admin("get", `/api/questions/search-${type}`).query({
        searchQuery: "a\0b"
      });

      expect(res.status).toBe(400);
    }
  );
});

describe("a failed contributor lookup after the write", () => {
  const calls = [
    ["approve", "put", "approve-classic", { category: "Math", difficulty: 2 }],
    ["reject", "delete", "reject-classic", { reason: "no" }],
    ["delete", "delete", "delete-classic", { reason: "no" }],
    ["update", "put", "update-classic", classicEdit({ difficulty: 4 })]
  ];

  afterEach(() => vi.restoreAllMocks());

  it.each(calls)(
    "%s still answers 200 with mailSent false",
    async (_, method, path, body) => {
      await createUser({ username: "author", email: "author@example.com" });
      const stored = await ClassicQuestion.create(
        classicDoc({ createdBy: "author" })
      );
      vi.spyOn(console, "error").mockImplementation(() => {});
      // Only the contributor lookup fails; the session lookup goes through.
      const findOne = User.findOne.bind(User);
      vi.spyOn(User, "findOne").mockImplementation((filter, ...rest) =>
        filter?.username === "author"
          ? { lean: () => Promise.reject(new Error("lookup failed")) }
          : findOne(filter, ...rest)
      );

      const res = await admin(
        method,
        `/api/questions/${path}/${stored._id}`
      ).send(body);

      expect(res.status).toBe(200);
      expect(res.body.mailSent).toBe(false);
      expect(mail.to("author@example.com")).toHaveLength(0);
    }
  );
});
