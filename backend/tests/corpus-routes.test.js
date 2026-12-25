import mongoose from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { purgeRetiredQuestions } from "../game/questionBank.js";
import { isCorrect } from "../game/rules.js";
import AuditLog from "../models/AuditLog.js";
import AnswerTally from "../models/AnswerTally.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import CorpusDismissal from "../models/CorpusDismissal.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import {
  TYPO,
  classic,
  daysAgo,
  keysOf,
  nearMiss,
  signalsOf,
  target
} from "./helpers/corpus.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

describe("GET /api/admin/corpus/signals", () => {
  it.each([
    ["admin", 200],
    ["superadmin", 200],
    ["basic", 403]
  ])("answers %s with %i", async (who, status) => {
    const res = await signalsOf(
      { type: "unplayed", format: "classic" },
      fixtures[who]
    );

    expect(res.status).toBe(status);
  });

  it("answers 401 without a session", async () => {
    const res = await request
      .get("/api/admin/corpus/signals")
      .query({ type: "unplayed", format: "classic" });

    expect(res.status).toBe(401);
  });

  it.each([
    { type: "foo", format: "classic" },
    { type: "alias", format: "classic" },
    { type: "unplayed" },
    { format: "classic" },
    { type: "unplayed", format: "classic", page: "-1" },
    { type: "unplayed", format: "classic", page: "1001" },
    { type: "unplayed", format: "classic", extra: "1" }
  ])("refuses %j", async (query) => {
    expect((await signalsOf(query)).status).toBe(400);
  });

  it("carries the whole stored question and the evidence", async () => {
    const question = await target({ reportCount: 2, createdBy: "ann" });
    await AnswerTally.create(nearMiss(question));

    const res = await signalsOf({ type: "alias", format: "knowledge" });

    expect(res.body).toEqual({
      hasMore: false,
      signals: [
        {
          key: `alias:${TYPO}`,
          type: "alias",
          format: "knowledge",
          question: expect.objectContaining({
            _id: String(question._id),
            question: "meme.jpg",
            correctOption: "Distracted Boyfriend",
            difficulty: 1,
            approved: true,
            createdBy: "ann",
            reportCount: 2,
            stats: { answered: 0, correct: 0 },
            type: "knowledge"
          }),
          evidence: {
            answered: 0,
            correctRate: null,
            topAnswers: [{ sample: TYPO, count: 3, nearMiss: true }],
            reports: 2
          }
        }
      ]
    });
  });

  it("never reads another kind of tally row, or a question players are not shown", async () => {
    const shown = await target();
    const retired = await target({ retired: true });
    await AnswerTally.collection.insertOne(
      nearMiss(shown, "x", 5, { kind: "prompt" })
    );
    await AnswerTally.create(nearMiss(retired));

    const res = await signalsOf({ type: "alias", format: "knowledge" });

    expect(res.body.signals).toEqual([]);
  });

  it("flags a classic question whose players agree on another option", async () => {
    await ClassicQuestion.create(
      classic({ stats: { answered: 40, correct: 12, picks: { 1: 12, 3: 28 } } })
    );

    const res = await signalsOf({ type: "answer-key", format: "classic" });

    expect(keysOf(res)).toEqual(["answer-key"]);
    expect(res.body.signals[0].evidence.picks).toEqual({ 1: 12, 3: 28 });
  });

  it("leaves out a dismissed signal and no other of the question", async () => {
    const question = await target();
    await AnswerTally.create([
      nearMiss(question, TYPO, 4),
      nearMiss(question, "distracted boyfrend", 3)
    ]);
    await CorpusDismissal.create({
      questionId: question._id,
      key: `alias:${TYPO}`,
      by: "admin"
    });

    const res = await signalsOf({ type: "alias", format: "knowledge" });

    expect(keysOf(res)).toEqual(["alias:distracted boyfrend"]);
  });

  it("answers pages of 50", async () => {
    await ClassicQuestion.insertMany(
      Array.from({ length: 120 }, (_, i) =>
        classic({ stats: { lastShownAt: daysAgo(200 + i) } })
      )
    );
    const page = async (number) => {
      const { body } = await signalsOf({
        type: "unplayed",
        format: "classic",
        page: String(number)
      });
      return body;
    };

    const pages = [await page(0), await page(1), await page(2)];

    expect(pages.map((p) => p.signals.length)).toEqual([50, 50, 20]);
    expect(pages.map((p) => p.hasMore)).toEqual([true, true, false]);
    const ids = pages.flatMap((p) => p.signals.map((s) => s.question._id));
    expect(new Set(ids).size).toBe(120);
    expect(mongoose.isValidObjectId(ids[0])).toBe(true);
  });
});

describe("what was learnt from play when a question changes", () => {
  const lastShownAt = daysAgo(3);
  const stats = { answered: 40, correct: 12, lastShownAt };

  // A question with a tally row, a dismissal and, on a Knowledge one, an accepted spelling.
  const withRows = async (question) => {
    await AnswerTally.create(nearMiss(question));
    await CorpusDismissal.create({ questionId: question._id, key: "unplayed" });
    return question;
  };
  const rowsOf = async ({ _id }) => [
    await AnswerTally.countDocuments({ questionId: _id }),
    await CorpusDismissal.countDocuments({ questionId: _id })
  ];
  const update = (type, { _id }, body) =>
    request
      .put(`/api/questions/update-${type}/${_id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send(body);
  const doge = () =>
    target({ correctOption: "Doge", aliases: ["doje"], stats });
  const edit = (question, correctOption, difficulty = 1) =>
    update("knowledge", question, {
      question: question.question,
      correctOption,
      difficulty
    });

  it("starts over for a new answer, keeping when it was last shown", async () => {
    const question = await withRows(await doge());
    const other = await withRows(await target());
    await AnswerTally.collection.insertOne(
      nearMiss(question, "x", 5, { kind: "prompt" })
    );

    const res = await edit(question, "Cheems");

    expect(res.status).toBe(200);
    const after = await KnowledgeQuestion.findById(question._id).lean();
    expect(after.stats).toEqual({ answered: 0, correct: 0, lastShownAt });
    expect(after).not.toHaveProperty("aliases");
    expect(isCorrect("knowledge", "doje", after)).toBe(false);
    // The row of another kind is not a wrong answer and stays.
    expect(await rowsOf(question)).toEqual([1, 0]);
    expect(await rowsOf(other)).toEqual([1, 1]);
  });

  it.each([
    ["options", { options: ["A", "B", "C", "E"] }],
    ["keyed option", { correctOption: 2 }]
  ])("starts a classic question over for new %s", async (_what, change) => {
    const fields = classic({ stats: { ...stats, picks: { 1: 12, 2: 28 } } });
    const question = await withRows(await ClassicQuestion.create(fields));

    await update("classic", question, { ...fields, ...change });

    const after = await ClassicQuestion.findById(question._id).lean();
    expect(after.stats).toEqual({ answered: 0, correct: 0, lastShownAt });
    expect((await rowsOf(question))[1]).toBe(0);
  });

  it("keeps everything for a change of difficulty alone", async () => {
    const question = await withRows(await doge());

    await edit(question, "Doge", 2);

    const after = await KnowledgeQuestion.findById(question._id).lean();
    expect(after).toMatchObject({ difficulty: 2, aliases: ["doje"], stats });
    expect(await rowsOf(question)).toEqual([1, 1]);
  });

  it.each([
    ["case", "doge"],
    ["spacing", "Do ge"]
  ])("keeps everything for an answer changed only in %s", async (_in, to) => {
    const question = await withRows(await doge());

    const res = await edit(question, to);

    expect(res.status).toBe(200);
    const after = await KnowledgeQuestion.findById(question._id).lean();
    expect(after).toMatchObject({
      correctOption: to,
      aliases: ["doje"],
      stats
    });
    expect(await rowsOf(question)).toEqual([1, 1]);
  });

  it("keeps everything when the edit cannot be recorded", async () => {
    const question = await withRows(await doge());
    vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

    const res = await edit(question, "Cheems");

    expect(res.status).toBe(500);
    expect(await rowsOf(question)).toEqual([1, 1]);
    vi.restoreAllMocks();
  });

  it("drops the rows of a retired question the purge deletes", async () => {
    const question = await withRows(await target({ retired: true }));
    const kept = await withRows(await target());

    expect(await purgeRetiredQuestions()).toBe(1);

    expect(await rowsOf(question)).toEqual([0, 0]);
    expect(await rowsOf(kept)).toEqual([1, 1]);
  });

  it("drops the rows of a question deleted at once", async () => {
    const question = await withRows(await target());

    const res = await request
      .delete(`/api/questions/delete-knowledge/${question._id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ reason: "Stale" });

    expect(res.status).toBe(200);
    expect(await rowsOf(question)).toEqual([0, 0]);
  });
});
