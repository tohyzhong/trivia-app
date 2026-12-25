import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import AnswerName from "../models/AnswerName.js";
import AnswerTally from "../models/AnswerTally.js";
import AuditLog from "../models/AuditLog.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import CorpusDismissal from "../models/CorpusDismissal.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import {
  TYPO,
  classic,
  keysOf,
  nearMiss,
  signalsOf,
  swappedBank,
  target
} from "./helpers/corpus.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

const STALE = "This signal is out of date.";
const ALIAS = `alias:${TYPO}`;

const post = (route, body, as = fixtures.admin) =>
  request
    .post(`/api/admin/corpus/${route}`)
    .set("Cookie", as.cookie)
    .send(body);

const ref = (question, format, key) => ({
  questionId: String(question._id),
  format,
  key
});

const apply = (question, format, key) =>
  post("apply", ref(question, format, key));
const dismiss = (question, format, key) =>
  post("dismiss", ref(question, format, key));

const stored = (Model, { _id }) => Model.findById(_id).lean();

const rowsOf = async (action) =>
  (await AuditLog.find({ action }).lean()).map(({ actor, target, detail }) => ({
    actor,
    target,
    detail
  }));

// A question with one near miss typed often enough.
const misspelled = async (fields) => {
  const question = await target(fields);
  await AnswerTally.create(nearMiss(question));
  return question;
};

// What another request stores after the signal was read and before the change is written.
const beforeTheWrite = (change) => {
  const transaction = mongoose.connection.transaction.bind(mongoose.connection);
  vi.spyOn(mongoose.connection, "transaction").mockImplementationOnce(
    async (work) => {
      await change();
      return transaction(work);
    }
  );
};

// The refusal of an accepted spelling: its tally row is still there and nothing was recorded.
const expectNoSpelling = async (res, message, aliases) => {
  expect([res.status, res.body.message]).toEqual([409, message]);
  expect(await AnswerTally.countDocuments()).toBe(1);
  expect((await KnowledgeQuestion.findOne().lean()).aliases).toEqual(aliases);
  expect(await rowsOf("corpus_apply")).toEqual([]);
};

afterEach(() => vi.restoreAllMocks());

describe("POST /api/admin/corpus/apply", () => {
  it("sets the suggested difficulty and records the change", async () => {
    const [first] = await swappedBank();

    const res = await apply(first, "classic", "difficulty:1");

    expect([res.status, res.body]).toEqual([200, { message: "Applied." }]);
    expect((await stored(ClassicQuestion, first)).difficulty).toBe(1);
    expect(await rowsOf("corpus_apply")).toEqual([
      {
        actor: "admin",
        target: `classic:${first._id}`,
        detail: "difficulty 5->1"
      }
    ]);
  });

  it("accepts the spelling once, and drops its tally row", async () => {
    const question = await misspelled();

    const first = await apply(question, "knowledge", ALIAS);
    const again = await apply(question, "knowledge", ALIAS);

    expect(first.status).toBe(200);
    expect([again.status, again.body.message]).toEqual([409, STALE]);
    expect((await stored(KnowledgeQuestion, question)).aliases).toEqual([TYPO]);
    expect(await AnswerTally.countDocuments()).toBe(0);
    expect(await rowsOf("corpus_apply")).toEqual([
      {
        actor: "admin",
        target: `knowledge:${question._id}`,
        detail: `alias ${TYPO}`
      }
    ]);
  });

  it("accepts a tenth spelling", async () => {
    const nine = Array.from({ length: 9 }, (_, i) => `spelling ${i}`);
    const question = await misspelled({ aliases: nine });

    const res = await apply(question, "knowledge", ALIAS);

    expect(res.status).toBe(200);
    expect((await stored(KnowledgeQuestion, question)).aliases).toEqual([
      ...nine,
      TYPO
    ]);
  });

  it("refuses an eleventh spelling and keeps the tally row", async () => {
    const full = Array.from({ length: 10 }, (_, i) => `spelling ${i}`);
    const question = await misspelled({ aliases: full });

    const res = await apply(question, "knowledge", ALIAS);

    await expectNoSpelling(
      res,
      "This question already has 10 accepted spellings.",
      full
    );
  });

  it("refuses a spelling for an answer edited meanwhile", async () => {
    const question = await misspelled();
    beforeTheWrite(() =>
      KnowledgeQuestion.updateOne(
        { _id: question._id },
        { correctOption: "Cheems" }
      )
    );

    const res = await apply(question, "knowledge", ALIAS);

    await expectNoSpelling(res, "This question was edited.", undefined);
  });

  it("refuses a spelling for a question retired meanwhile", async () => {
    const question = await misspelled();
    beforeTheWrite(() =>
      KnowledgeQuestion.updateOne({ _id: question._id }, { retired: true })
    );

    const res = await apply(question, "knowledge", ALIAS);

    await expectNoSpelling(res, STALE, undefined);
  });

  it.each([
    ["relabelled", { difficulty: 4 }],
    ["retired", { retired: true }]
  ])(
    "refuses a difficulty for a question %s meanwhile",
    async (_how, change) => {
      const [first] = await swappedBank();
      beforeTheWrite(() =>
        ClassicQuestion.updateOne({ _id: first._id }, change)
      );

      const res = await apply(first, "classic", "difficulty:1");

      expect([res.status, res.body.message]).toEqual([409, STALE]);
      expect((await stored(ClassicQuestion, first)).difficulty).toBe(
        change.difficulty ?? 5
      );
      expect(await rowsOf("corpus_apply")).toEqual([]);
    }
  );

  it("refuses a key that is no current signal of the question", async () => {
    const [first] = await swappedBank();

    const res = await apply(first, "classic", "difficulty:2");

    expect([res.status, res.body.message]).toEqual([409, STALE]);
    expect((await stored(ClassicQuestion, first)).difficulty).toBe(5);
    expect(await rowsOf("corpus_apply")).toEqual([]);
  });

  it("refuses a spelling that is another question's answer, and marks it", async () => {
    const question = await misspelled();
    await AnswerName.create({ name: TYPO, norm: TYPO, count: 1 });

    const listed = await signalsOf({ type: "alias", format: "knowledge" });
    const res = await apply(question, "knowledge", ALIAS);

    expect(listed.body.signals[0].evidence.knownName).toBe(true);
    await expectNoSpelling(
      res,
      "This spelling is another question's answer.",
      undefined
    );
  });

  it("accepts a name that no question answers any more", async () => {
    const question = await misspelled();
    await AnswerName.create({ name: TYPO, norm: TYPO, count: 0 });

    const listed = await signalsOf({ type: "alias", format: "knowledge" });
    const res = await apply(question, "knowledge", ALIAS);

    expect(listed.body.signals[0].evidence).not.toHaveProperty("knownName");
    expect(res.status).toBe(200);
  });

  // Each takes two UTF-16 units, so the longest spelling the tally keeps is 80 units long.
  it("accepts a spelling of 40 characters from outside the basic plane", async () => {
    const long = "𐌰".repeat(40);
    const question = await target();
    await AnswerTally.create(nearMiss(question, long));

    const res = await apply(question, "knowledge", `alias:${long}`);

    expect(res.status).toBe(200);
    expect((await stored(KnowledgeQuestion, question)).aliases).toEqual([long]);
  });

  it("refuses a signal that was dismissed", async () => {
    const question = await misspelled();
    await dismiss(question, "knowledge", ALIAS);

    const res = await apply(question, "knowledge", ALIAS);

    await expectNoSpelling(res, STALE, undefined);
  });

  it("changes nothing when the audit row cannot be written", async () => {
    const question = await misspelled();
    vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

    const res = await apply(question, "knowledge", ALIAS);

    expect(res.status).toBe(500);
    expect(await AnswerTally.countDocuments()).toBe(1);
    expect((await stored(KnowledgeQuestion, question)).aliases).toBeUndefined();
  });
});

describe("an accepted spelling in play", () => {
  const typeAndLock = async (lobby) => {
    await lobby.submit(lobby.host, TYPO);
    await lobby.lock(lobby.host);
  };

  it("scores in a round opened afterwards, not in one already open", async () => {
    const lobby = await createLobby({
      type: "solo-knowledge",
      members: 1,
      settings: { difficulty: 1, numQuestions: 3 }
    });
    await KnowledgeQuestion.updateMany(
      {},
      { correctOption: "Distracted Boyfriend" }
    );
    await lobby.start();
    const { questionIds } = (await lobby.document()).gameState;
    for (const _id of questionIds.slice(0, 2)) {
      await AnswerTally.create(nearMiss({ _id }));
      expect((await apply({ _id }, "knowledge", ALIAS)).status).toBe(200);
    }

    await typeAndLock(lobby);
    await lobby.advance(lobby.host);
    await typeAndLock(lobby);

    const { playerStates } = (await lobby.document()).gameState;
    expect(playerStates[lobby.host.username].answerHistory).toEqual({
      1: "wrong",
      2: "correct"
    });
  });
});

describe("POST /api/admin/corpus/dismiss", () => {
  it("records a dismissal once, however often it is sent", async () => {
    const question = await misspelled();

    const first = await dismiss(question, "knowledge", ALIAS);
    const again = await dismiss(question, "knowledge", ALIAS);

    expect([first.status, again.status]).toEqual([200, 200]);
    expect(again.body).toEqual({ message: "Dismissed." });
    expect(await CorpusDismissal.find().lean()).toMatchObject([
      { key: ALIAS, by: "admin" }
    ]);
    expect(await rowsOf("corpus_dismiss")).toEqual([
      { actor: "admin", target: `knowledge:${question._id}`, detail: ALIAS }
    ]);
  });

  it("hides that suggestion and shows a different one later", async () => {
    const [first] = await swappedBank();
    const difficulty = { type: "difficulty", format: "classic" };

    await dismiss(first, "classic", "difficulty:1");
    expect(keysOf(await signalsOf(difficulty))).toEqual(["difficulty:5"]);

    // Right 73 times, the first question now ranks in the middle fifth.
    await ClassicQuestion.updateOne(
      { _id: first._id },
      { "stats.correct": 73 }
    );
    expect(keysOf(await signalsOf(difficulty))).toContain("difficulty:3");
  });

  it.each([
    ["that does not exist", "knowledge", {}],
    ["of the other bank", "classic", {}],
    ["that is retired", "knowledge", { retired: true }]
  ])("answers 404 for a question %s", async (name, format, fields) => {
    const question = name.includes("not exist")
      ? { _id: new mongoose.Types.ObjectId() }
      : await target(fields);

    const res = await dismiss(question, format, "unplayed");

    expect([res.status, res.body.message]).toEqual([
      404,
      "Question not found."
    ]);
    expect(await CorpusDismissal.countDocuments()).toBe(0);
    expect(await rowsOf("corpus_dismiss")).toEqual([]);
  });

  it("stores nothing when the audit row cannot be written", async () => {
    const question = await target();
    vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

    const res = await dismiss(question, "knowledge", "unplayed");

    expect(res.status).toBe(500);
    expect(await CorpusDismissal.countDocuments()).toBe(0);
  });
});

describe("the guards of the signal changes", () => {
  const good = {
    questionId: String(new mongoose.Types.ObjectId()),
    format: "classic",
    key: "difficulty:1"
  };

  it.each(["apply", "dismiss"])("%s is for staff only", async (route) => {
    const anonymous = await request
      .post(`/api/admin/corpus/${route}`)
      .send(good);

    expect(anonymous.status).toBe(401);
    expect((await post(route, good, fixtures.basic)).status).toBe(403);
  });

  it.each([
    ["apply", { key: "answer-key" }],
    ["apply", { key: "unplayed" }],
    ["apply", { key: "difficulty:6" }],
    ["apply", { questionId: "nope" }],
    ["apply", { format: "poll" }],
    ["apply", { difficulty: 1 }],
    ["dismiss", { key: "alias:" }],
    ["dismiss", { key: `alias:${"a".repeat(41)}` }],
    ["dismiss", { key: "difficulty:0" }],
    ["dismiss", { key: "answer-keys" }],
    ["dismiss", { questionId: "nope" }],
    ["dismiss", { extra: 1 }]
  ])("%s refuses %j", async (route, change) => {
    await ClassicQuestion.create(classic());

    const res = await post(route, { ...good, ...change });

    expect(res.status).toBe(400);
  });
});
