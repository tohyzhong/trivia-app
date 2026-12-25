import { describe, expect, it } from "vitest";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { png, storedPicture, upload, webp } from "./helpers/pictures.js";
import { RIGHTS } from "./helpers/rights.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const LEGACY = "https://cdn.example.test/meme.jpg";
const UNKNOWN = `/api/pictures/${"0".repeat(64)}.webp`;

const submit = (question) =>
  request
    .post("/api/questions/requestknowledge")
    .set("Cookie", fixtures.basic.cookie)
    .send({ question, answer: "Sigma", difficulty: 2, rights: RIGHTS });

const asAdmin = (path) =>
  request.put(`/api/questions/${path}`).set("Cookie", fixtures.admin.cookie);

const waiting = (question) =>
  KnowledgeQuestion.create({
    question,
    correctOption: "Sigma",
    difficulty: 2,
    approved: false
  });

const NOT_STORED = [
  ["an https address", () => LEGACY],
  ["a picture that was never uploaded", () => UNKNOWN],
  ["a path with something after it", async () => `${await storedPicture()}?x`],
  [
    "a picture path on another host",
    async () => `https://evil.example${await storedPicture()}`
  ]
];

describe("a knowledge question picture", () => {
  it("may be an uploaded one when submitted", async () => {
    const picture = await storedPicture();

    const res = await submit(picture);

    expect(res.status).toBe(201);
    expect((await KnowledgeQuestion.findOne({})).question).toBe(picture);
  });

  it.each(NOT_STORED)("cannot be submitted as %s", async (_name, value) => {
    const res = await submit(await value());

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/picture/i);
    expect(await KnowledgeQuestion.countDocuments({})).toBe(0);
  });

  it("may be changed to an uploaded one by an admin", async () => {
    const stored = await waiting(LEGACY);
    const picture = await storedPicture();

    const res = await asAdmin(`update-knowledge/${stored._id}`).send({
      question: picture,
      correctOption: "Sigma",
      difficulty: 2,
      rights: RIGHTS
    });

    expect(res.status).toBe(200);
    expect((await KnowledgeQuestion.findById(stored._id)).question).toBe(
      picture
    );
  });

  it.each(NOT_STORED)("cannot be changed to %s", async (_name, value) => {
    const stored = await waiting("/old.png");

    const res = await asAdmin(`update-knowledge/${stored._id}`).send({
      question: await value(),
      correctOption: "Sigma",
      difficulty: 2,
      rights: RIGHTS
    });

    expect(res.status).toBe(400);
    expect((await KnowledgeQuestion.findById(stored._id)).question).toBe(
      "/old.png"
    );
  });

  it("is approved when it is an uploaded one, whatever another one lacks", async () => {
    await waiting(UNKNOWN);
    const stored = await waiting(await storedPicture());

    const res = await asAdmin(`approve-knowledge/${stored._id}`).send({
      difficulty: 2
    });

    expect(res.status).toBe(200);
  });

  it.each([
    ["was never uploaded", () => UNKNOWN],
    [
      "is only a profile picture",
      () => storedPicture(webp(3, 3), { kind: "profile", forQuestion: false })
    ]
  ])("is not approved while its picture %s", async (_name, value) => {
    const stored = await waiting(await value());

    const res = await asAdmin(`approve-knowledge/${stored._id}`).send({
      difficulty: 2
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/picture/i);
    expect((await KnowledgeQuestion.findById(stored._id)).approved).toBe(false);
  });

  // A removed question's picture is taken down, and the question is gone for moderators.
  it("answers 404, not a missing picture, once the question is removed", async () => {
    const stored = await KnowledgeQuestion.create({
      question: UNKNOWN,
      correctOption: "Sigma",
      difficulty: 2,
      approved: false,
      retired: true
    });

    const res = await asAdmin(`approve-knowledge/${stored._id}`).send({
      difficulty: 2
    });

    expect(res.status).toBe(404);
  });
});

// Only a new or changed picture has to be an upload.
describe("a knowledge question stored with an outside address", () => {
  it("can have its other fields edited", async () => {
    const stored = await waiting(LEGACY);

    const res = await asAdmin(`update-knowledge/${stored._id}`).send({
      question: LEGACY,
      correctOption: "Tau",
      difficulty: 4
    });

    expect(res.status).toBe(200);
    expect(await KnowledgeQuestion.findById(stored._id)).toMatchObject({
      question: LEGACY,
      correctOption: "Tau",
      difficulty: 4
    });
  });

  it("can be approved", async () => {
    const stored = await waiting(LEGACY);

    const res = await asAdmin(`approve-knowledge/${stored._id}`).send({
      difficulty: 3
    });

    expect(res.status).toBe(200);
    expect(await KnowledgeQuestion.findById(stored._id)).toMatchObject({
      question: LEGACY,
      approved: true,
      difficulty: 3
    });
  });
});

describe("a picture uploaded as a profile picture", () => {
  // Small and square, so both routes rebuild it into the same bytes.
  const send = async (kind, player) =>
    (await upload(kind, player, png(256, 256))).body.picture;

  it("is not a question picture", async () => {
    const theirs = await send("profile", await createUser());

    const res = await submit(theirs);

    expect(res.status).toBe(400);
    expect(await KnowledgeQuestion.countDocuments({})).toBe(0);
  });

  it.each([
    ["before", ["profile", "question"]],
    ["after", ["question", "profile"]]
  ])(
    "is one once the same file is uploaded for a question %s that",
    async (_name, kinds) => {
      const player = await createUser();
      const paths = [];
      for (const kind of kinds) paths.push(await send(kind, player));

      const res = await submit(paths[0]);

      expect(paths[1]).toBe(paths[0]);
      expect(res.status).toBe(201);
    }
  );
});
