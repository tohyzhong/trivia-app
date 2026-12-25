import { afterEach, describe, expect, it, vi } from "vitest";
import AnswerTally from "../models/AnswerTally.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import {
  TYPO,
  classic,
  nearMiss,
  swappedBank,
  target
} from "./helpers/corpus.js";
import { after, fakedRound, stateOf, until } from "./helpers/clockFixtures.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

const CHANGED =
  "This question was changed since you opened it. Reload it and try again.";

const asAdmin = (method, path) =>
  request[method](path).set("Cookie", fixtures.admin.cookie);
const save = (stored, change, type = "classic") =>
  asAdmin("put", `/api/questions/update-${type}/${stored._id}`).send({
    ...stored,
    ...change
  });
const stored = (Model, _id) => Model.findById(_id).lean();
const apply = (question, format, key) =>
  asAdmin("post", "/api/admin/corpus/apply").send({
    questionId: String(question._id),
    format,
    key
  });
const created = async (fields) => {
  const { _id } = await ClassicQuestion.create(classic(fields));
  return stored(ClassicQuestion, _id);
};

describe("saving a question from a copy that is out of date", () => {
  it("cannot undo a difficulty applied since the copy was read", async () => {
    // The first question is labelled 5 and belongs at 1.
    await swappedBank();
    const copy = await ClassicQuestion.findOne({ difficulty: 5 })
      .sort({ _id: 1 })
      .lean();
    expect((await apply(copy, "classic", "difficulty:1")).status).toBe(200);

    const res = await save(copy, { explanation: "Reworded." });

    expect(res.status).toBe(409);
    expect(res.body.message).toBe(CHANGED);
    // What the dashboard reloads with.
    expect(res.body.question).toMatchObject({ difficulty: 1, __v: 1 });
    expect(await stored(ClassicQuestion, copy._id)).toMatchObject({
      difficulty: 1,
      explanation: "Because."
    });
  });

  it("is refused for all but one of two saves at once", async () => {
    const copy = await created();

    const results = await Promise.all([
      save(copy, { explanation: "First." }),
      save(copy, { explanation: "Second." })
    ]);

    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    const winner = results[0].status === 200 ? "First." : "Second.";
    expect(await stored(ClassicQuestion, copy._id)).toMatchObject({
      explanation: winner,
      __v: 1
    });
  });

  it("saves from the current copy, and again from the stamp that save left", async () => {
    const copy = await created();

    const first = await save(copy, { explanation: "First." });
    const second = await save(
      { ...copy, explanation: "First.", __v: 1 },
      { difficulty: 2 }
    );

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(await stored(ClassicQuestion, copy._id)).toMatchObject({
      difficulty: 2,
      __v: 2
    });
  });

  it("is not checked for a body without a stamp", async () => {
    const copy = await created();
    await save(copy, { difficulty: 3 });
    const unstamped = { ...copy };
    delete unstamped.__v;

    const res = await save(unstamped, { difficulty: 2 });

    expect(res.status).toBe(200);
    expect((await stored(ClassicQuestion, copy._id)).difficulty).toBe(2);
  });

  it("counts a question stored without a stamp as stamp 0", async () => {
    const { insertedId } =
      await ClassicQuestion.collection.insertOne(classic());
    const copy = { ...(await stored(ClassicQuestion, insertedId)), __v: 0 };

    const first = await save(copy, { difficulty: 2 });
    const second = await save(copy, { difficulty: 3 });

    expect([first.status, second.status]).toEqual([200, 409]);
    expect(await stored(ClassicQuestion, insertedId)).toMatchObject({
      difficulty: 2,
      __v: 1
    });
  });

  it.each(["1", -1, 1.5, null])("refuses the stamp %j", async (stamp) => {
    const copy = await created();

    const res = await save(copy, { __v: stamp, difficulty: 2 });

    expect(res.status).toBe(400);
    expect((await stored(ClassicQuestion, copy._id)).difficulty).toBe(1);
  });
});

describe("approving from a copy that is out of date", () => {
  const approve = (copy, __v) =>
    asAdmin("put", `/api/questions/approve-classic/${copy._id}`).send({
      category: "General",
      difficulty: 1,
      __v
    });

  it("cannot write its category and difficulty over a change saved since", async () => {
    const copy = await created({ approved: false, createdBy: "ann" });
    await save(copy, { category: "Testing", difficulty: 4 });

    const res = await approve(copy, 0);

    expect(res.status).toBe(409);
    expect(res.body.message).toBe(CHANGED);
    expect(res.body.question).toMatchObject({ difficulty: 4, __v: 1 });
    expect(await stored(ClassicQuestion, copy._id)).toMatchObject({
      approved: false,
      category: "Testing",
      difficulty: 4
    });
  });

  it("is accepted without a stamp, as a save is", async () => {
    const copy = await created({ approved: false, createdBy: "ann" });
    await save(copy, { difficulty: 4 });

    expect((await approve(copy, undefined)).status).toBe(200);
  });

  it.each(["1", -1, 1.5, null])("refuses the stamp %j", async (stamp) => {
    const copy = await created({ approved: false, createdBy: "ann" });

    const res = await approve(copy, stamp);

    expect(res.status).toBe(400);
    expect((await stored(ClassicQuestion, copy._id)).approved).toBe(false);
  });

  it("goes through from the current copy", async () => {
    const copy = await created({ approved: false, createdBy: "ann" });
    await save(copy, { difficulty: 4 });

    expect((await approve(copy, 1)).status).toBe(200);
  });

  it("still says a question was already moderated", async () => {
    const copy = await created({ approved: false, createdBy: "ann" });
    await approve(copy, 0);

    const res = await approve(copy, 0);

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("This question was already moderated.");
  });
});

describe("play and reports leave the stamp alone", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("so an open editor can still save a question that is being played", async () => {
    const { lobby, openedAt } = await fakedRound();
    await lobby.submit(lobby.players[0], 1);
    vi.setSystemTime(after(openedAt, 60_000));
    await lobby.closeDue();
    const { _id } = (await stateOf(lobby)).question;
    await until(
      async () => (await stored(ClassicQuestion, _id)).stats?.answered
    );
    vi.useRealTimers();

    const report = await request
      .post("/api/question-reports")
      .set("Cookie", fixtures.basic.cookie)
      .send({ questionId: String(_id), reason: "Unclear" });

    expect(report.status).toBe(200);
    const question = await stored(ClassicQuestion, _id);
    expect(question.reportCount).toBe(1);
    expect(question.__v ?? 0).toBe(0);
  });
});

describe("a write that changes a question moves its stamp on", () => {
  const stampOf = async (Model, _id) => (await stored(Model, _id)).__v;

  it("approving", async () => {
    const copy = await created({ approved: false, createdBy: "ann" });

    await asAdmin("put", `/api/questions/approve-classic/${copy._id}`).send({
      category: "General",
      difficulty: 1
    });

    expect(await stampOf(ClassicQuestion, copy._id)).toBe(1);
  });

  it("accepting a spelling", async () => {
    const question = await target();
    await AnswerTally.create(nearMiss(question));

    const res = await apply(question, "knowledge", `alias:${TYPO}`);

    expect(res.status).toBe(200);
    expect(await stampOf(KnowledgeQuestion, question._id)).toBe(1);
  });
});
