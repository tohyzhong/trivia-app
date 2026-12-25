import { describe, expect, it } from "vitest";
import { recordCrowdAnswers } from "../game/crowdRecord.js";
import AnswerTally from "../models/AnswerTally.js";
import AuditLog from "../models/AuditLog.js";
import CrowdAnswer from "../models/CrowdAnswer.js";
import Prompt from "../models/Prompt.js";
import { concurrently } from "./helpers/concurrently.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const UNKNOWN = "0123456789abcdef01234567";
const MARKUP = "<img src=x onerror=alert(1)>";
const { admin } = fixtures;

const seed = (names = ["Grumpy Cat", "Nyan", "Maru"]) =>
  Prompt.create({
    question: "Name a meme with a cat",
    answers: names.map((name) => ({ name, tier: "common" })),
    approved: true
  });
const queue = (questionId, norm, extra = {}) =>
  AnswerTally.create({
    questionId,
    norm,
    sample: norm,
    count: 1,
    lastAt: new Date(),
    kind: "prompt",
    ...extra
  });

const list = (id) =>
  request.get(`/api/prompts/${id}/suggestions`).set("Cookie", admin.cookie);
const promptList = () =>
  request.get("/api/prompts").set("Cookie", admin.cookie);
const resolve = (id, body) =>
  request
    .post(`/api/prompts/${id}/suggestions/resolve`)
    .set("Cookie", admin.cookie)
    .send(body);
const add = (norm, name = norm) => ({
  action: "add",
  norm,
  name,
  tier: "rare"
});

const answerNames = async (id) =>
  (await Prompt.findById(id).lean()).answers.map((a) => a.name);
const queued = async () =>
  (await AnswerTally.find().sort({ norm: 1 }).lean()).map((row) => row.norm);
const actions = async () =>
  (await AuditLog.find().lean()).map(({ action, target }) => [action, target]);

describe("the suggestion queue of a prompt", () => {
  it("lists its own suggestions, most given first", async () => {
    const prompt = await seed();
    await queue(prompt._id, "loaf cat", { count: 2, sample: "Loaf Cat" });
    await queue(prompt._id, "box cat", { count: 7 });
    await queue(UNKNOWN, "other prompt", { count: 9 });
    await queue(prompt._id, "knowledge tally", { kind: undefined });

    const res = await list(prompt._id);

    expect(res.body).toEqual({
      suggestions: [
        { norm: "box cat", sample: "box cat", count: 7 },
        { norm: "loaf cat", sample: "Loaf Cat", count: 2 }
      ]
    });
  });

  it("lists at most 50", async () => {
    const prompt = await seed();
    await Promise.all(
      Array.from({ length: 51 }, (_, i) =>
        queue(prompt._id, `cat ${i}`, { count: i + 1 })
      )
    );

    const { suggestions } = (await list(prompt._id)).body;

    expect(suggestions).toHaveLength(50);
    expect(suggestions.at(-1).count).toBe(2);
  });

  it("is 404 for an unknown prompt", async () => {
    expect((await list(UNKNOWN)).status).toBe(404);
  });

  it("counts accounts and puts nothing into the prompt by itself", async () => {
    const prompt = await seed();
    const users = ["alpha1", "bravo2", "delta3"];
    await Promise.all(users.map((username) => createUser({ username })));
    const lobby = {
      players: Object.fromEntries(users.map((user) => [user, {}])),
      gameState: {
        round: 1,
        promptDocs: [prompt.toObject()],
        answers: Object.fromEntries(
          users.map((user) => [user, { option: MARKUP }])
        )
      }
    };

    await recordCrowdAnswers(lobby, new Date());
    await recordCrowdAnswers(lobby, new Date());

    const res = await list(prompt._id);
    expect(res.type).toBe("application/json");
    expect(res.body.suggestions).toEqual([
      expect.objectContaining({ sample: MARKUP, count: 3 })
    ]);
    expect(await answerNames(prompt._id)).toHaveLength(3);
  });
});

describe("adding a suggestion", () => {
  it("adds the answer at the chosen tier and empties its row", async () => {
    const prompt = await seed();
    await queue(prompt._id, "loaf cat", { count: 3 });

    const res = await resolve(prompt._id, add("loaf cat", "Loaf Cat"));

    expect(res.status).toBe(200);
    const stored = (await Prompt.findById(prompt._id).lean()).answers[3];
    expect(stored).toMatchObject({ name: "Loaf Cat", tier: "rare" });
    expect(res.body.answer._id).toBe(String(stored._id));
    // The add moved the stamp: the editor's next save must name the new one.
    expect(res.body.version).toBe(1);
    expect(await queued()).toEqual([]);
    expect(await actions()).toEqual([
      ["prompt_suggestion_add", `prompt:${prompt._id}`]
    ]);
    // The write bypasses the model, so the stored prompt is checked against it here.
    await (await Prompt.findById(prompt._id)).validate();
  });

  it("adds it once when resolved twice at the same time", async () => {
    const prompt = await seed();
    await queue(prompt._id, "loaf cat", { count: 3 });

    const replies = await concurrently(2, () =>
      resolve(prompt._id, add("loaf cat"))
    );

    expect(replies.map((r) => r.status).sort()).toEqual([200, 404]);
    expect(await answerNames(prompt._id)).toHaveLength(4);
    expect(await AuditLog.countDocuments()).toBe(1);
  });

  it("adds one name once when two rows are given it at the same time", async () => {
    const prompt = await seed();
    await queue(prompt._id, "loaf cat");
    await queue(prompt._id, "bread cat");

    const replies = await concurrently(2, (i) =>
      resolve(prompt._id, add(["loaf cat", "bread cat"][i], "Loaf"))
    );

    expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await answerNames(prompt._id)).toHaveLength(4);
    expect(await queued()).toHaveLength(1);
  });

  it.each([
    ["to a prompt with 40 answers", 40, "Loaf Cat"],
    ["under a name the prompt has", 3, "grumpy cat!"]
  ])("is 409 %s and keeps the row", async (_, count, name) => {
    const names = ["Grumpy Cat"];
    for (let i = 1; i < count; i++) names.push(`Meme ${i}`);
    const prompt = await seed(names);
    await queue(prompt._id, "loaf cat");

    const res = await resolve(prompt._id, add("loaf cat", name));

    expect(res.status).toBe(409);
    expect(await answerNames(prompt._id)).toHaveLength(count);
    expect(await queued()).toEqual(["loaf cat"]);
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it("takes an answer into a prompt of 39", async () => {
    const names = ["Grumpy Cat"];
    for (let i = 1; i < 39; i++) names.push(`Meme ${i}`);
    const prompt = await seed(names);
    await queue(prompt._id, "loaf cat");

    const res = await resolve(prompt._id, add("loaf cat", "Loaf Cat"));

    expect(res.status).toBe(200);
    expect(await answerNames(prompt._id)).toHaveLength(40);
  });

  it("is 409 for a save that the add overtook, and keeps the added answer", async () => {
    const prompt = await seed();
    await queue(prompt._id, "loaf cat", { count: 3 });
    const listed = (await promptList()).body.prompts[0];
    await resolve(prompt._id, add("loaf cat", "Loaf Cat"));

    const res = await request
      .put(`/api/prompts/${prompt._id}`)
      .set("Cookie", admin.cookie)
      .send({
        version: listed.version,
        question: listed.question,
        approved: true,
        answers: listed.answers
      });

    expect(res.status).toBe(409);
    expect(await answerNames(prompt._id)).toHaveLength(4);
    expect((await AuditLog.find().lean()).map((row) => row.action)).toEqual([
      "prompt_suggestion_add"
    ]);
  });
});

describe("dismissing a suggestion", () => {
  it("removes only that row", async () => {
    const prompt = await seed();
    await queue(prompt._id, "loaf cat");
    await queue(prompt._id, "box cat");
    await queue(UNKNOWN, "loaf cat");

    const res = await resolve(prompt._id, {
      action: "dismiss",
      norm: "loaf cat"
    });

    expect(res.status).toBe(200);
    expect(await queued()).toEqual(["box cat", "loaf cat"]);
    const kept = await AnswerTally.findOne({ norm: "loaf cat" });
    expect(String(kept.questionId)).toBe(UNKNOWN);
    expect(await answerNames(prompt._id)).toHaveLength(3);
    expect(await actions()).toEqual([
      ["prompt_suggestion_dismiss", `prompt:${prompt._id}`]
    ]);
  });

  it("is 404 when the prompt is gone, and keeps the row", async () => {
    const prompt = await seed();
    await queue(prompt._id, "loaf cat");
    await Prompt.deleteOne({ _id: prompt._id });

    const res = await resolve(prompt._id, {
      action: "dismiss",
      norm: "loaf cat"
    });

    expect(res.status).toBe(404);
    expect(await queued()).toEqual(["loaf cat"]);
    expect(await AuditLog.countDocuments()).toBe(0);
  });
});

describe("deleting a prompt", () => {
  it("takes its suggestion queue and its crowd answers with it", async () => {
    const prompt = await seed();
    await queue(prompt._id, "loaf cat");
    await queue(prompt._id, "box cat");
    await CrowdAnswer.create({
      prompt: prompt._id,
      user: "alpha1",
      answer: null,
      at: new Date()
    });
    // A tally of another kind on the same id is not the prompt's queue.
    await queue(prompt._id, "knowledge tally", { kind: undefined });

    const res = await request
      .delete(`/api/prompts/${prompt._id}`)
      .set("Cookie", admin.cookie)
      .send({ version: 0 });

    expect(res.status).toBe(200);
    expect(await AnswerTally.countDocuments({ questionId: prompt._id })).toBe(
      1
    );
    expect(
      await AnswerTally.countDocuments({
        questionId: prompt._id,
        kind: "prompt"
      })
    ).toBe(0);
    expect(await CrowdAnswer.countDocuments()).toBe(0);
  });

  it("leaves an answer being added with the truth about the prompt", async () => {
    const prompt = await seed();
    await queue(prompt._id, "loaf cat");

    const [deleted, added] = await concurrently(2, (i) =>
      i
        ? resolve(prompt._id, add("loaf cat"))
        : request
            .delete(`/api/prompts/${prompt._id}`)
            .set("Cookie", admin.cookie)
            .send({ version: 0 })
    );

    // Either the add landed and the delete, now stale, was refused, or the delete won and the
    // add was told the prompt is gone. The add never claims the prompt was full, and none 500s.
    expect([200, 409]).toContain(deleted.status);
    expect([200, 404]).toContain(added.status);
    expect(deleted.status === 409).toBe(added.status === 200);
    expect(await Prompt.countDocuments()).toBe(added.status === 200 ? 1 : 0);
    if (added.status === 200) {
      expect(await answerNames(prompt._id)).toHaveLength(4);
    }
    expect(await AnswerTally.countDocuments()).toBe(0);
  });
});

describe("what cannot be resolved", () => {
  it.each(["add", "dismiss"])(
    "%s is 404 for a text that is not queued",
    async (action) => {
      const prompt = await seed();
      await queue(prompt._id, "loaf cat", { kind: undefined });
      const body = action === "add" ? add("loaf cat") : { action, norm: "x" };

      const res = await resolve(prompt._id, body);

      expect(res.status).toBe(404);
      expect(await queued()).toEqual(["loaf cat"]);
      expect(await answerNames(prompt._id)).toHaveLength(3);
      expect(await AuditLog.countDocuments()).toBe(0);
    }
  );

  it("takes a suggestion of 60 characters, however they are encoded", async () => {
    const prompt = await seed();
    const norm = "\u{1F63A}".repeat(60);
    await queue(prompt._id, norm);

    const res = await resolve(prompt._id, { action: "dismiss", norm });

    expect(res.status).toBe(200);
  });

  it.each([
    ["an empty text", { action: "dismiss", norm: "" }],
    ["61 characters", { action: "dismiss", norm: "a".repeat(61) }],
    ["a number", { action: "dismiss", norm: 5 }],
    ["a query operator", { action: "dismiss", norm: { $ne: null } }],
    ["an unknown action", { action: "approve", norm: "loaf cat" }],
    ["add without a name", { action: "add", norm: "loaf cat", tier: "rare" }],
    ["a name of 61 characters", add("loaf cat", "n".repeat(61))],
    ["a tier outside the five", { ...add("loaf cat"), tier: "legendary" }],
    ["a control character in the name", add("loaf cat", "Loaf\u0007Cat")]
  ])("refuses %s with 400 and writes nothing", async (_, body) => {
    const prompt = await seed();
    await queue(prompt._id, "loaf cat");

    const res = await resolve(prompt._id, body);

    expect(res.status).toBe(400);
    expect(await queued()).toEqual(["loaf cat"]);
    expect(await answerNames(prompt._id)).toHaveLength(3);
    expect(await AuditLog.countDocuments()).toBe(0);
  });
});
