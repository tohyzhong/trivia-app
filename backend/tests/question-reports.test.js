import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import { draw } from "../game/questionBank.js";
import AuditLog from "../models/AuditLog.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import QuestionReport from "../models/QuestionReport.js";
import { concurrently } from "./helpers/concurrently.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

let players;

beforeEach(async () => {
  players = [];
  for (const username of ["ann", "ben", "cal", "dee"])
    players.push(await createUser({ username }));
});

// A player's contribution that no moderator has approved: the community bank.
const communityQuestion = (extra = {}) =>
  ClassicQuestion.create({
    question: "Which one?",
    options: ["a", "b", "c", "d"],
    correctOption: 1,
    explanation: "Because.",
    category: "Community",
    difficulty: 1,
    approved: false,
    ...extra
  });

const report = (player, question, reason = "Unclear") =>
  request
    .post("/api/question-reports")
    .set("Cookie", player.cookie)
    .send({ questionId: String(question._id), reason });

const reportBy = async (count, question) => {
  for (const player of players.slice(0, count)) await report(player, question);
};

const countOf = async (question) =>
  (await question.constructor.findById(question._id).lean()).reportCount;

const drawn = async (categories = ["Community"]) => {
  const { questionIds } = await draw({
    type: "classic",
    count: 10,
    difficulty: 5,
    categories
  });
  return questionIds.map(String).sort();
};

const ids = (...questions) => questions.map((q) => String(q._id)).sort();

const reportedQueue = async () => {
  const res = await request
    .get("/api/questions/fetch-classic?reported=1")
    .set("Cookie", fixtures.admin.cookie);
  return res.body.questions;
};

const queued = async () => (await reportedQueue()).map((q) => q._id);

const reasonsQueued = async () =>
  (await reportedQueue()).map((q) => q.reportReasons);

const approve = (question) =>
  request
    .put(`/api/questions/approve-classic/${question._id}`)
    .set("Cookie", fixtures.admin.cookie)
    .send({ category: "Math", difficulty: 1 });

const keep = (question, account = fixtures.admin) =>
  request
    .put(`/api/question-reports/keep-classic/${question._id}`)
    .set("Cookie", account.cookie);

describe("POST /api/question-reports", () => {
  it.each(["Wrong answer", "Unclear", "Picture broken", "Not suitable"])(
    "stores a report with the reason %s",
    async (reason) => {
      const question = await communityQuestion();

      const res = await report(players[0], question, reason);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ message: "Thanks for the report." });
      expect(await QuestionReport.find().lean()).toMatchObject([
        { questionId: question._id, reporter: "ann", reason }
      ]);
      expect(await countOf(question)).toBe(1);
    }
  );

  it.each([
    ["a reason outside the list", { reason: "Spam" }],
    ["no reason", { reason: undefined }],
    ["a malformed id", { questionId: "nope" }],
    ["a field it does not name", { note: "x" }]
  ])("answers 400 to %s and stores nothing", async (_, change) => {
    const question = await communityQuestion();

    const res = await request
      .post("/api/question-reports")
      .set("Cookie", players[0].cookie)
      .send({ questionId: question.id, reason: "Unclear", ...change });

    expect(res.status).toBe(400);
    expect(await QuestionReport.countDocuments()).toBe(0);
    expect(await countOf(question)).toBeUndefined();
  });

  it.each([
    ["does not exist", async () => ({ _id: new mongoose.Types.ObjectId() })],
    ["was deleted", () => communityQuestion({ retired: true })]
  ])("answers 404 for a question that %s", async (_, make) => {
    const res = await report(players[0], await make());

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Question not found." });
    expect(await QuestionReport.countDocuments()).toBe(0);
  });

  it("counts a knowledge question too", async () => {
    const question = await KnowledgeQuestion.create({
      question: "https://cdn.example.test/meme.jpg",
      correctOption: "Meme",
      difficulty: 1,
      approved: true
    });

    const res = await report(players[0], question, "Picture broken");

    expect(res.status).toBe(200);
    expect(await countOf(question)).toBe(1);
  });

  it("answers a repeat like the first report and counts the player once", async () => {
    const question = await communityQuestion();
    await report(players[0], question);

    const res = await report(players[0], question, "Not suitable");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: "Thanks for the report." });
    expect(await countOf(question)).toBe(1);
    expect(await QuestionReport.countDocuments()).toBe(1);
  });

  it("counts one of a player's parallel reports", async () => {
    const question = await communityQuestion();

    const all = await concurrently(5, () => report(players[0], question));

    expect(all.map((res) => res.status)).toEqual(Array(5).fill(200));
    expect(await countOf(question)).toBe(1);
  });

  it("loses no count when three players report at once", async () => {
    const question = await communityQuestion();

    await concurrently(3, (i) => report(players[i], question));

    expect(await countOf(question)).toBe(3);
  });

  it("refuses a game-banned account", async () => {
    const banned = await createUser({ gameBan: true });

    const res = await report(banned, await communityQuestion());

    expect(res.status).toBe(403);
    expect(await QuestionReport.countDocuments()).toBe(0);
  });
});

describe("a reported community question", () => {
  it("is drawn with two reports and no longer with three", async () => {
    const untouched = await communityQuestion();
    const twice = await communityQuestion();
    const thrice = await communityQuestion();
    await reportBy(2, twice);
    await reportBy(3, thrice);

    expect(await drawn()).toEqual(ids(untouched, twice));
  });

  it("leaves a hidden knowledge question out of the community draw", async () => {
    const [shown, hidden] = await KnowledgeQuestion.create(
      ["shown", "hidden"].map((name) => ({
        question: `https://cdn.example.test/${name}.jpg`,
        correctOption: "Meme",
        difficulty: 1,
        approved: false
      }))
    );
    await reportBy(3, hidden);

    const { questionIds } = await draw({
      type: "knowledge",
      count: 10,
      difficulty: 5,
      community: true
    });

    expect(questionIds.map(String)).toEqual(ids(shown));
  });

  it("does not hide an approved question", async () => {
    const approved = await communityQuestion({
      category: "Math",
      approved: true
    });
    await reportBy(3, approved);

    expect(await drawn(["Math"])).toEqual(ids(approved));
  });

  it("is drawn in its category once an admin approves it", async () => {
    const question = await communityQuestion();
    await reportBy(3, question);

    await approve(question);

    expect(await drawn(["Math"])).toEqual(ids(question));
    expect(await queued()).toEqual([]);
  });
});

describe("the reported view of the review queue", () => {
  const approvedQuestion = () =>
    communityQuestion({ category: "Math", approved: true });

  it("lists an approved question at two reports, not at one", async () => {
    const question = await approvedQuestion();

    await report(players[0], question);
    expect(await queued()).toEqual([]);

    await report(players[1], question);
    expect(await queued()).toEqual(ids(question));
  });

  it("says why, the most frequent reason first", async () => {
    const question = await approvedQuestion();
    await report(players[0], question, "Unclear");
    await report(players[1], question, "Wrong answer");
    await report(players[2], question, "Wrong answer");

    expect(await reasonsQueued()).toEqual([
      [
        { reason: "Wrong answer", count: 2 },
        { reason: "Unclear", count: 1 }
      ]
    ]);
  });

  it("gives each question its own reasons, also after a decision on another", async () => {
    const first = await approvedQuestion();
    const second = await approvedQuestion();
    for (const player of players.slice(0, 2)) {
      await report(player, first, "Unclear");
      await report(player, second, "Wrong answer");
    }
    const ofSecond = [{ reason: "Wrong answer", count: 2 }];

    expect(await reasonsQueued()).toEqual([
      [{ reason: "Unclear", count: 2 }],
      ofSecond
    ]);
    await keep(first);
    expect(await reasonsQueued()).toEqual([ofSecond]);
  });

  it.each([
    ["keeps", approvedQuestion, (question) => keep(question)],
    ["approves", communityQuestion, approve]
  ])(
    "drops the reasons an admin decided on when one %s the question",
    async (_, make, decide) => {
      const question = await make();
      await reportBy(2, question);
      await decide(question);

      await report(players[2], question, "Not suitable");
      await report(players[3], question, "Not suitable");

      expect(await reasonsQueued()).toEqual([
        [{ reason: "Not suitable", count: 2 }]
      ]);
    }
  );
});

describe("PUT /api/question-reports/keep-:type/:questionId", () => {
  it("clears the reports of a hidden question, which is drawn again", async () => {
    const question = await communityQuestion();
    await reportBy(3, question);

    const res = await keep(question);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: "Question kept." });
    expect(await countOf(question)).toBeUndefined();
    expect(await drawn()).toEqual(ids(question));
    expect(await AuditLog.find().lean()).toMatchObject([
      {
        action: "question_keep",
        actor: "admin",
        target: `classic:${question.id}`,
        reqId: res.headers["x-request-id"]
      }
    ]);
  });

  it("takes a reported approved question out of the review queue", async () => {
    const question = await communityQuestion({
      category: "Math",
      approved: true
    });
    await reportBy(2, question);
    expect(await queued()).toEqual(ids(question));

    await keep(question);

    expect(await queued()).toEqual([]);
  });

  it("does not let an earlier reporter count again", async () => {
    const question = await communityQuestion();
    await reportBy(3, question);
    await keep(question);

    await report(players[0], question);
    expect(await countOf(question)).toBeUndefined();

    await report(players[3], question);
    expect(await countOf(question)).toBe(1);
  });

  it.each([
    ["nobody reported", {}],
    ["was deleted after its reports", { retired: true, reportCount: 3 }]
  ])("answers 404 for a question that %s, with no audit row", async (_, as) => {
    const res = await keep(await communityQuestion(as));

    expect(res.status).toBe(404);
    expect(res.body.message).toMatch(/reported/i);
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it("is for staff only", async () => {
    const question = await communityQuestion();
    await reportBy(1, question);

    const res = await keep(question, players[1]);

    expect(res.status).toBe(403);
    expect(await countOf(question)).toBe(1);
  });
});
