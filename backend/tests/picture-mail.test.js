import sharp from "sharp";
import { describe, expect, it } from "vitest";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { mail } from "./helpers/fakes.js";
import {
  clearPng,
  expectAttachedPicture,
  storedPicture,
  upload,
  webp
} from "./helpers/pictures.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const question = async (picture, approved) => {
  await createUser({ username: "author", email: "author@example.com" });
  return KnowledgeQuestion.create({
    question: picture,
    correctOption: "Sigma",
    difficulty: 1,
    approved,
    createdBy: "author"
  });
};

const asAdmin = (method, path) =>
  request[method](`/api/questions/${path}`).set(
    "Cookie",
    fixtures.admin.cookie
  );

const MAILS = [
  [
    "approval",
    false,
    (q) => asAdmin("put", `approve-knowledge/${q._id}`).send({ difficulty: 2 })
  ],
  [
    "rejection",
    false,
    (q) => asAdmin("delete", `reject-knowledge/${q._id}`).send({})
  ],
  [
    "edit",
    true,
    (q) =>
      asAdmin("put", `update-knowledge/${q._id}`).send({
        question: q.question,
        correctOption: "Sigma",
        difficulty: 3
      })
  ],
  [
    "deletion",
    true,
    (q) => asAdmin("delete", `delete-knowledge/${q._id}`).send({})
  ]
];

const sentBy = async (moderate, stored) => {
  const res = await moderate(stored);
  expect(res.body.mailSent).toBe(true);
  return mail.to("author@example.com")[0];
};

describe.each(MAILS)("the %s mail", (_name, approved, moderate) => {
  it("carries an uploaded picture as a JPEG attachment", async () => {
    const picture = await storedPicture(webp(800, 200));

    const sent = await sentBy(moderate, await question(picture, approved));

    expect(expectAttachedPicture(sent)).toEqual({ width: 800, height: 200 });
  });

  it("attaches nothing for an address stored under an earlier rule", async () => {
    const address = "https://cdn.example.test/m.jpg";

    const sent = await sentBy(moderate, await question(address, approved));

    expect(sent.attachments).toEqual([]);
    expect(sent.html).toContain(`src="${address}"`);
  });
});

// JPEG has no transparency, and a transparent pixel is stored as black.
describe("a transparent picture in a mail", () => {
  it("is shown on white", async () => {
    const player = await createUser();
    const { body } = await upload("question", player, clearPng(8, 8));
    const [, , moderate] = MAILS.find(([name]) => name === "rejection");

    const sent = await sentBy(moderate, await question(body.picture, false));

    const [{ content }] = sent.attachments;
    const [first] = await sharp(content).raw().toBuffer();
    expect(first).toBeGreaterThan(250);
  });
});
