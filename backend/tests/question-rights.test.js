import { describe, expect, it } from "vitest";
import { publicGameState } from "../game/publicState.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { storedPicture, webp } from "./helpers/pictures.js";
import { RIGHTS } from "./helpers/rights.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const CONFIRM = "Confirm that you have the right to use this picture.";
const WEB_LINK = "Enter a web link that starts with http:// or https://.";
const TOO_LONG = "The source link must be at most 300 characters long.";
// "https://example.com/" is 20 characters.
const linkOf = (length) => `https://example.com/${"a".repeat(length - 20)}`;

const submit = (question, rights, account = fixtures.basic) =>
  request
    .post("/api/questions/requestknowledge")
    .set("Cookie", account.cookie)
    .send({ question, answer: "Sigma", difficulty: 2, rights });

const asAdmin = (path) =>
  request.put(`/api/questions/${path}`).set("Cookie", fixtures.admin.cookie);

const claimed = async () =>
  KnowledgeQuestion.create({
    question: await storedPicture(),
    correctOption: "Sigma",
    difficulty: 2,
    approved: false,
    rights: {
      confirmedBy: "someone",
      source: "https://example.com/first",
      at: new Date("2026-01-01T00:00:00Z")
    }
  });

const update = (stored, change) =>
  asAdmin(`update-knowledge/${stored._id}`).send({
    question: stored.question,
    correctOption: stored.correctOption,
    difficulty: stored.difficulty,
    ...change
  });

const claimOf = async ({ _id }) =>
  (await KnowledgeQuestion.findById(_id).lean()).rights;

const source = (value) => ({ confirmed: true, source: value });

const REFUSED = [
  ["no claim", undefined, CONFIRM],
  ["a claim that is not confirmed", { ...RIGHTS, confirmed: false }, CONFIRM],
  ["a claim naming who confirmed", { ...RIGHTS, confirmedBy: "eve" }, null],
  ["a claim without a source", { confirmed: true }, WEB_LINK],
  ["an empty source", source("   "), WEB_LINK],
  ["a source that is no address", source("my camera roll"), WEB_LINK],
  ["a javascript: address", source("javascript:alert(1)"), WEB_LINK],
  ["a data: address", source("data:text/html,<b>x</b>"), WEB_LINK],
  ["an ftp: address", source("ftp://x"), WEB_LINK],
  ["an address with a user name", source("https://user@host/"), WEB_LINK],
  ["an address with a password", source("https://user:pw@host/"), WEB_LINK],
  ["a source of 301 characters", source(linkOf(301)), TOO_LONG]
];

describe("the rights claim of a submitted knowledge question", () => {
  it.each(REFUSED)(
    "refuses %s and stores nothing",
    async (_n, rights, says) => {
      const res = await submit(await storedPicture(), rights);

      expect(res.status).toBe(400);
      if (says) expect(res.body.message).toBe(says);
      expect(await KnowledgeQuestion.countDocuments({})).toBe(0);
    }
  );

  it("is stored with the session's name, the parsed link and the time", async () => {
    const before = Date.now();

    const res = await submit(
      await storedPicture(),
      source("  HTTPS://Example.com  ")
    );

    expect(res.status).toBe(201);
    const { rights } = await KnowledgeQuestion.findOne({}).lean();
    expect(rights.confirmedBy).toBe(fixtures.basic.username);
    expect(rights.source).toBe("https://example.com/");
    expect(rights.at.getTime()).toBeGreaterThanOrEqual(before);
    expect(rights.at.getTime()).toBeLessThanOrEqual(Date.now());
    expect(rights).not.toHaveProperty("confirmed");
  });

  it("stores an internationalised host in its punycode form", async () => {
    await submit(await storedPicture(), source("https://bücher.de/"));

    const { rights } = await KnowledgeQuestion.findOne({}).lean();
    expect(rights.source).toBe("https://xn--bcher-kva.de/");
  });

  it("takes a source of 300 characters", async () => {
    const res = await submit(await storedPicture(), source(linkOf(300)));

    expect(res.status).toBe(201);
  });

  it("is each player's own when two submit the same picture", async () => {
    const picture = await storedPicture();
    const other = await createUser();

    await submit(picture, source("https://example.com/first"));
    await submit(picture, source("https://example.com/second"), other);

    const stored = await KnowledgeQuestion.find({}).lean();
    expect(
      stored.map((q) => [q.rights.confirmedBy, q.rights.source]).sort()
    ).toEqual(
      [
        [fixtures.basic.username, "https://example.com/first"],
        [other.username, "https://example.com/second"]
      ].sort()
    );
  });
});

describe("the rights claim when an admin edits a knowledge question", () => {
  it("is not needed to change only the difficulty, and stays as it was", async () => {
    const stored = await claimed();

    const res = await update(stored, { difficulty: 4 });

    expect(res.status).toBe(200);
    expect((await claimOf(stored)).confirmedBy).toBe("someone");
  });

  it("is not needed for a question stored without one", async () => {
    const stored = await KnowledgeQuestion.create({
      question: "/old.png",
      correctOption: "Sigma",
      difficulty: 2,
      approved: false
    });

    const res = await update(stored, { difficulty: 4 });

    expect(res.status).toBe(200);
    expect(await claimOf(stored)).toBeUndefined();
  });

  // The dashboard sends the stored question back whole, its claim included.
  it.each([
    ["the stored claim sent back", { confirmedBy: "someone" }],
    ["another claim", RIGHTS]
  ])("is not rewritten by %s without a new picture", async (_n, rights) => {
    const stored = await claimed();

    const res = await update(stored, { difficulty: 4, rights });

    expect(res.status).toBe(200);
    expect((await claimOf(stored)).source).toBe("https://example.com/first");
    expect((await claimOf(stored)).confirmedBy).toBe("someone");
  });

  it.each(REFUSED)(
    "refuses %s with a new picture",
    async (_name, rights, says) => {
      const stored = await claimed();
      const picture = await storedPicture(webp(2, 2));

      const res = await update(stored, { question: picture, rights });

      expect(res.status).toBe(400);
      if (says) expect(res.body.message).toBe(says);
      const kept = await KnowledgeQuestion.findById(stored._id);
      expect(kept.question).toBe(stored.question);
      expect(kept.rights.confirmedBy).toBe("someone");
    }
  );

  it("is replaced, under the admin's name, along with the picture", async () => {
    const stored = await claimed();
    const picture = await storedPicture(webp(2, 2));

    const res = await update(stored, {
      question: picture,
      rights: source("https://example.com/second")
    });

    expect(res.status).toBe(200);
    const rights = await claimOf(stored);
    expect(rights.confirmedBy).toBe(fixtures.admin.username);
    expect(rights.source).toBe("https://example.com/second");
  });

  it("stays through an approval", async () => {
    const stored = await claimed();

    await asAdmin(`approve-knowledge/${stored._id}`).send({ difficulty: 2 });

    expect((await claimOf(stored)).confirmedBy).toBe("someone");
  });
});

describe("the game state players see", () => {
  it.each([false, true])(
    "leaves the claim out, with the answer revealed: %s",
    (answerRevealed) => {
      const state = publicGameState({
        gameType: "solo-knowledge",
        gameState: {
          answerRevealed,
          playerStates: {},
          question: {
            _id: "1",
            question: "/p.webp",
            correctOption: "Sigma",
            rights: { confirmedBy: "someone", source: "https://example.com/" }
          }
        }
      });

      expect(JSON.stringify(state)).not.toContain("example.com");
      expect(JSON.stringify(state)).not.toContain("someone");
    }
  );
});
