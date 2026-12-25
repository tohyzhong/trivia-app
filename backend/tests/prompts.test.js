import { describe, expect, it } from "vitest";
import { draw } from "../game/questionBank.js";
import AuditLog from "../models/AuditLog.js";
import Prompt from "../models/Prompt.js";
import prompts from "../scripts/fixtures/prompts.json" with { type: "json" };
import { concurrently } from "./helpers/concurrently.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

const [cats] = prompts;
const { admin, basic } = fixtures;

const as = (account, method, path) =>
  request[method](`/api/prompts${path}`).set("Cookie", account.cookie);
const staff = (method, path = "") => as(admin, method, path);

const answer = (name, extra = {}) => ({ name, tier: "common", ...extra });
const three = () => [answer("Grumpy Cat"), answer("Nyan"), answer("Maru")];
const body = (changes = {}) => ({
  question: "Name a meme with a cat",
  answers: three(),
  ...changes
});
const seed = (changes = {}) =>
  Prompt.create({
    question: cats.question,
    answers: cats.answers,
    approved: true,
    createdBy: "staffwriter",
    ...changes
  });
const actions = async () =>
  (await AuditLog.find().lean()).map(({ action, target }) => [action, target]);
// Rejects a stored prompt that breaks the model's rules, which no draw would take.
const meetsModel = async () => (await Prompt.findOne()).validate();

describe("a body sent without a session", () => {
  it("is not read, however large", async () => {
    const res = await request
      .post("/api/prompts")
      .send({ question: "q".repeat(100_000) });

    expect(res.status).toBe(401);
  });

  it("is not read from a player at an upper-case address, however large", async () => {
    // Express mounts case-insensitively, so this reaches the staff guard unread.
    const res = await request
      .post("/API/PROMPTS")
      .set("Cookie", basic.cookie)
      .send({ question: "q".repeat(100_000) });

    expect(res.status).toBe(403);
  });

  it("is not read from a player at an encoded address, however large", async () => {
    // The router matches the raw path, so no route takes it; the parser skips it all the same.
    const res = await request
      .post("/api/promp%74s")
      .set("Cookie", basic.cookie)
      .send({ question: "q".repeat(100_000) });

    expect(res.status).toBe(404);
  });

  it("is not read from a player either, however large", async () => {
    const res = await as(basic, "post", "").send({
      question: "q".repeat(100_000)
    });

    expect(res.status).toBe(403);
  });
});

describe("a body the prompt routes cannot take", () => {
  it("is 413 over the limit, with the error shape", async () => {
    const res = await staff("post").send(body({ filler: "x".repeat(70_000) }));

    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ message: "Request body too large." });
    expect(res.body.requestId).toBeTruthy();
  });

  it("is 400 malformed, with the error shape", async () => {
    const res = await request
      .post("/api/prompts")
      .set("Cookie", admin.cookie)
      .set("Content-Type", "application/json")
      .send('{"question":');

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ message: "Invalid request." });
    expect(res.body.requestId).toBeTruthy();
  });
});

describe("creating and listing prompts", () => {
  it("stores an approved prompt under its writer with one audit row", async () => {
    const res = await staff("post").send(body());

    expect(res.status).toBe(201);
    const [stored] = await Prompt.find().lean();
    expect(stored).toMatchObject({
      question: "Name a meme with a cat",
      approved: true,
      createdBy: "admin"
    });
    expect(stored.answers.map((a) => a.name)).toEqual([
      "Grumpy Cat",
      "Nyan",
      "Maru"
    ]);
    expect(await actions()).toEqual([
      ["prompt_create", `prompt:${stored._id}`]
    ]);
    await meetsModel();
  });

  it("lists a page of prompts with their answers and answer count, found by text", async () => {
    const found = await seed({ question: "Name a meme with a (cat)" });
    await seed({ question: "Name a meme with a dog", approved: false });

    const all = await staff("get");
    const some = await staff("get").query({ q: "(cat)", page: "1" });

    expect(all.body).toMatchObject({ page: 1, pages: 1, total: 2 });
    expect(some.body.prompts).toEqual([
      expect.objectContaining({
        _id: String(found._id),
        question: "Name a meme with a (cat)",
        approved: true,
        answerCount: cats.answers.length,
        version: 0
      })
    ]);
    expect(some.body.prompts[0].answers[0]).toMatchObject({
      name: cats.answers[0].name,
      tier: cats.answers[0].tier
    });
    expect(some.body.prompts[0]).not.toHaveProperty("createdBy");
  });
});

describe("who may use the prompt routes", () => {
  const ID = "0123456789abcdef01234567";

  it.each([
    ["get", ""],
    ["post", ""],
    ["put", `/${ID}`],
    ["delete", `/${ID}`],
    ["get", `/${ID}/suggestions`],
    ["post", `/${ID}/suggestions/resolve`]
  ])(
    "answers %s %s 403 to a player and 401 signed out",
    async (method, path) => {
      const player = await as(basic, method, path).send(body());
      const anonymous = await request[method](`/api/prompts${path}`).send(
        body()
      );

      expect(player.status).toBe(403);
      expect(anonymous.status).toBe(401);
      expect(await Prompt.countDocuments()).toBe(0);
      expect(await AuditLog.countDocuments()).toBe(0);
    }
  );
});

const many = (count) =>
  Array.from({ length: count }, (_, i) => answer(`Meme ${i}`));
const withFirst = (changes) => {
  const [first, ...rest] = three();
  return body({ answers: [{ ...first, ...changes }, ...rest] });
};

// Bodies over the model's limits or unfit to show; none may change what is stored.
const REFUSED = [
  ["2 answers", body({ answers: many(2) })],
  ["a 41st answer", body({ answers: many(41) })],
  ["a 6th alias", withFirst({ aliases: ["a1", "a2", "a3", "a4", "a5", "a6"] })],
  ["an alias of two answers", withFirst({ aliases: ["NYAN!"] })],
  ["a question of 141 characters", body({ question: "q".repeat(141) })],
  ["a tier outside the five", withFirst({ tier: "legendary" })],
  ["a blank question", body({ question: "   " })],
  ["a name of 61 characters", withFirst({ name: "n".repeat(61) })],
  ["a control character in a name", withFirst({ name: "Grumpy\u0007Cat" })],
  ["a line break in an alias", withFirst({ aliases: ["Tard\nar"] })],
  ["a null character in the question", body({ question: "Cat\u0000?" })],
  ["answers that are not objects", body({ answers: [null, null, null] })],
  ["a field of its own", body({ createdBy: "someoneelse" })]
];

describe("the limits of a new prompt", () => {
  it.each(REFUSED)("refuses %s and stores nothing", async (_, sent) => {
    const res = await staff("post").send(sent);

    expect(res.status).toBe(400);
    expect(await Prompt.countDocuments()).toBe(0);
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it("takes the largest prompt the limits allow", async () => {
    const long = (i) => "\u7b11".repeat(58) + String(i).padStart(2, "0");
    const answers = Array.from({ length: 40 }, (_, i) =>
      answer(long(i), {
        aliases: ["a", "b", "c", "d", "e"].map((x) => x + long(i).slice(1))
      })
    );

    const res = await staff("post").send(
      body({ question: "\u7b11".repeat(140), answers })
    );

    expect(res.status).toBe(201);
  });
});

const UNKNOWN = "0123456789abcdef01234567";
const storedPrompt = async () => (await Prompt.find().lean())[0];
// What the editor sends back for a stored prompt; `version` is what it read.
const edit = ({ version = 0, question, answers }, changes = {}) => ({
  version,
  question,
  answers: answers.map(({ _id, name, aliases, tier }) => ({
    _id: String(_id),
    name,
    aliases,
    tier
  })),
  approved: true,
  ...changes
});

describe("replacing a prompt", () => {
  it("keeps the id of a renamed answer and gives a new one a new id", async () => {
    await seed();
    const before = await storedPrompt();
    const sent = edit(before, { question: "Name a cat meme" });
    sent.answers[0] = {
      ...sent.answers[0],
      name: "Tard",
      aliases: [],
      tier: "rare"
    };
    sent.answers[1] = { name: "Smudge", tier: "krillion" };

    const res = await staff("put", `/${before._id}`).send(sent);

    expect(res.status).toBe(200);
    const after = await storedPrompt();
    expect(after).toMatchObject({
      question: "Name a cat meme",
      createdBy: "staffwriter"
    });
    expect(after.answers[0]).toMatchObject({
      _id: before.answers[0]._id,
      name: "Tard",
      tier: "rare"
    });
    expect(after.answers[1].name).toBe("Smudge");
    expect(before.answers.map((a) => String(a._id))).not.toContain(
      String(after.answers[1]._id)
    );
    expect(res.body.prompt.version).toBe(1);
    expect(await actions()).toEqual([
      ["prompt_update", `prompt:${before._id}`]
    ]);
    await meetsModel();
  });

  it("takes a prompt out of every draw once it is not approved", async () => {
    await seed();
    const before = await storedPrompt();

    await staff("put", `/${before._id}`).send(
      edit(before, { approved: false })
    );

    const drawn = await draw({ type: "prompts", count: 1, difficulty: 5 });
    expect(drawn.promptDocs).toEqual([]);
  });

  it.each(REFUSED)("refuses %s and changes nothing", async (_, sent) => {
    await seed();
    const before = await storedPrompt();

    const res = await staff("put", `/${before._id}`).send({
      approved: true,
      ...sent
    });

    expect(res.status).toBe(400);
    expect(await storedPrompt()).toEqual(before);
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it.each([
    ["an answer id twice", (answers) => answers[0]._id],
    ["an answer id the prompt does not have", () => UNKNOWN]
  ])("refuses %s", async (_, idOf) => {
    await seed();
    const before = await storedPrompt();
    const sent = edit(before);
    sent.answers[1]._id = idOf(sent.answers);

    const res = await staff("put", `/${before._id}`).send(sent);

    expect(res.status).toBe(400);
    expect(await storedPrompt()).toEqual(before);
    expect(await AuditLog.countDocuments()).toBe(0);
  });
});

// The stamp the editor read: a write against a newer one is refused instead of overwriting it.
describe("a prompt someone else changed", () => {
  it.each(["put", "delete"])(
    "answers a stale %s 409 and changes nothing",
    async (method) => {
      const prompt = await seed();
      await Prompt.updateOne({ _id: prompt._id }, { $inc: { __v: 1 } });
      const res =
        method === "put"
          ? await staff("put", `/${prompt._id}`).send(
              edit(await storedPrompt())
            )
          : await staff("delete", `/${prompt._id}`).send({ version: 0 });

      expect(res.status).toBe(409);
      expect(await storedPrompt()).toMatchObject({
        question: cats.question,
        __v: 1
      });
      expect(await AuditLog.countDocuments()).toBe(0);
    }
  );

  it("answers two racing saves one 200 and one 409", async () => {
    await seed();
    const before = await storedPrompt();
    const sent = edit(before, { question: "Name a cat meme" });

    const replies = await concurrently(2, () =>
      staff("put", `/${before._id}`).send(sent)
    );

    expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await storedPrompt()).question).toBe("Name a cat meme");
    expect(await AuditLog.countDocuments()).toBe(1);
  });
});

describe("deleting a prompt", () => {
  it("removes it with one audit row", async () => {
    const prompt = await seed();
    await seed({ question: "Name another" });

    const res = await staff("delete", `/${prompt._id}`).send({ version: 0 });

    expect(res.status).toBe(200);
    expect((await Prompt.find().lean()).map((p) => p.question)).toEqual([
      "Name another"
    ]);
    expect(await actions()).toEqual([
      ["prompt_delete", `prompt:${prompt._id}`]
    ]);
  });
});

describe("a prompt that is not there", () => {
  it.each(["put", "delete"])(
    "answers %s 404, or 400 for a broken id",
    async (method) => {
      await seed();
      const sent = edit(await storedPrompt());
      sent.answers.forEach((a) => delete a._id);
      const body = method === "put" ? sent : { version: sent.version };

      const missing = await staff(method, `/${UNKNOWN}`).send(body);
      const broken = await staff(method, "/zzz").send(body);

      expect(missing.status).toBe(404);
      expect(broken.status).toBe(400);
      expect(await AuditLog.countDocuments()).toBe(0);
    }
  );
});
