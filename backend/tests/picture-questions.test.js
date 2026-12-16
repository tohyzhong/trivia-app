import { describe, expect, it } from "vitest";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { png, storedPicture, upload } from "./helpers/pictures.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const UNKNOWN = `/api/pictures/${"0".repeat(64)}.webp`;

const submit = (question) =>
  request
    .post("/api/questions/requestknowledge")
    .set("Cookie", fixtures.basic.cookie)
    .send({ question, answer: "Sigma", difficulty: 2 });

const edit = async (question) => {
  const stored = await KnowledgeQuestion.create({
    question: "/old.png",
    correctOption: "Sigma",
    difficulty: 2,
    approved: false
  });
  const res = await request
    .put(`/api/questions/update-knowledge/${stored._id}`)
    .set("Cookie", fixtures.admin.cookie)
    .send({ question, correctOption: "Sigma", difficulty: 2 });
  const after = await KnowledgeQuestion.findById(stored._id);
  return { res, after: after.question };
};

describe("an uploaded picture on a knowledge question", () => {
  it("may be submitted", async () => {
    const picture = await storedPicture();

    const res = await submit(picture);

    expect(res.status).toBe(201);
    expect((await KnowledgeQuestion.findOne({})).question).toBe(picture);
  });

  it("may replace the picture in an admin's edit", async () => {
    const picture = await storedPicture();

    const { res, after } = await edit(picture);

    expect(res.status).toBe(200);
    expect(after).toBe(picture);
  });

  it("must be stored, on submission and on edit", async () => {
    const submitted = await submit(UNKNOWN);
    const { res, after } = await edit(UNKNOWN);

    expect([submitted.status, res.status]).toEqual([400, 400]);
    expect(after).toBe("/old.png");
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
