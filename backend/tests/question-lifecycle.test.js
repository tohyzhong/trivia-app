import { beforeEach, describe, expect, it } from "vitest";
import { draw, purgeRetiredQuestions } from "../game/questionBank.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Lobby from "../models/Lobby.js";
import { buildAnswerNames } from "../game/answerNames.js";
import AnswerName from "../models/AnswerName.js";
import { SEEDED_PICTURE, storedPicture } from "./helpers/pictures.js";
import { concurrently } from "./helpers/concurrently.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

beforeEach(() => storedPicture());

const classic = (n, extra = {}) => ({
  question: `Classic ${n}?`,
  options: ["A", "B", "C", "D"],
  correctOption: 1,
  explanation: "Because.",
  category: "General",
  difficulty: 1,
  ...extra
});

const knowledge = (answer, extra = {}) => ({
  question: SEEDED_PICTURE,
  correctOption: answer,
  difficulty: 1,
  ...extra
});

// Stored without Mongoose, so a field the schema would default stays missing, as in the
// bundled question bank.
const storeRaw = async (Model, docs) =>
  (await Model.collection.insertMany(docs)).insertedIds;

const asAdmin = (method, path) =>
  request[method](path).set("Cookie", fixtures.admin.cookie);
const remove = (type, id) =>
  asAdmin("delete", `/api/questions/delete-${type}/${id}`).send({
    reason: "no longer wanted"
  });

describe("drawing questions", () => {
  it("never draws a rejected or retired question, and a missing approved field counts as playable", async () => {
    const ids = await storeRaw(ClassicQuestion, [
      classic(1),
      classic(2, { approved: true }),
      classic(3, { approved: false }),
      classic(4, { retired: true }),
      classic(5, { approved: true, retired: false })
    ]);

    const { questionIds } = await draw({
      type: "classic",
      count: 5,
      difficulty: 5,
      categories: ["General"]
    });

    expect(questionIds.map(String).sort()).toEqual(
      [ids[0], ids[1], ids[4]].map(String).sort()
    );
  });

  it("draws knowledge questions the same way", async () => {
    const ids = await storeRaw(KnowledgeQuestion, [
      knowledge("Missing"),
      knowledge("Approved", { approved: true }),
      knowledge("Rejected", { approved: false }),
      knowledge("Retired", { retired: true })
    ]);

    const { questionIds } = await draw({
      type: "knowledge",
      count: 4,
      difficulty: 5
    });

    expect(questionIds.map(String).sort()).toEqual(
      [ids[0], ids[1]].map(String).sort()
    );
  });

  it("draws the contributed knowledge questions only in community mode, and never a retired one", async () => {
    const ids = await storeRaw(KnowledgeQuestion, [
      knowledge("Approved", { approved: true }),
      knowledge("Waiting", { approved: false }),
      knowledge("Waiting but retired", { approved: false, retired: true })
    ]);

    const { questionIds } = await draw({
      type: "knowledge",
      count: 3,
      difficulty: 5,
      community: true
    });

    expect(questionIds.map(String)).toEqual([String(ids[1])]);
  });

  it("draws the contributed classic questions in community mode, and never a retired one", async () => {
    const waiting = { category: "Community", approved: false };
    const ids = await storeRaw(ClassicQuestion, [
      classic(1, { approved: true }),
      classic(2, waiting),
      classic(3, { ...waiting, retired: true })
    ]);

    const { questionIds } = await draw({
      type: "classic",
      count: 3,
      difficulty: 5,
      categories: ["Community"]
    });

    expect(questionIds.map(String)).toEqual([String(ids[1])]);
  });

  it("starts a classic community lobby from the contributed questions", async () => {
    const lobby = await createLobby({
      settings: { categories: ["Community"], numQuestions: 3 }
    });
    const ids = await storeRaw(
      ClassicQuestion,
      [1, 2, 3].map((n) =>
        classic(n, { category: "Community", approved: false })
      )
    );

    await lobby.start();

    const { questionIds } = (await lobby.document()).gameState;
    expect(questionIds.map(String).sort()).toEqual(
      Object.values(ids).map(String).sort()
    );
  });

  it("keeps to the categories and the highest difficulty, and reports each pick's category", async () => {
    await storeRaw(ClassicQuestion, [
      classic(1, { category: "Math", difficulty: 2 }),
      classic(2, { category: "Math", difficulty: 4 }),
      classic(3, { category: "Art", difficulty: 1 }),
      classic(4, { category: "Music", difficulty: 1 })
    ]);

    const { questionIds, questionCategories, question } = await draw({
      type: "classic",
      count: 10,
      difficulty: 3,
      categories: ["Math", "Art"]
    });

    expect(questionIds).toHaveLength(2);
    expect(questionCategories.sort()).toEqual(["Art", "Math"]);
    expect(questionIds).toContainEqual(question._id);
  });

  it("draws fewer questions than asked when the bank holds fewer, and none from an empty bank", async () => {
    await storeRaw(KnowledgeQuestion, [knowledge("Only one")]);

    const some = await draw({ type: "knowledge", count: 5, difficulty: 5 });
    const none = await draw({
      type: "classic",
      count: 5,
      difficulty: 5,
      categories: ["General"]
    });

    expect(some.questionIds).toHaveLength(1);
    expect(none).toMatchObject({ questionIds: [], question: null });
  });

  it("picks every question about equally often, the newest included", async () => {
    await storeRaw(
      KnowledgeQuestion,
      ["a", "b", "c"].map((answer) => knowledge(answer))
    );
    const picks = new Map();

    for (let i = 0; i < 300; i++) {
      const { question } = await draw({
        type: "knowledge",
        count: 1,
        difficulty: 5
      });
      picks.set(
        question.correctOption,
        (picks.get(question.correctOption) ?? 0) + 1
      );
    }

    // 100 picks each on average; the spread of 300 fair draws stays within 55 to 145.
    expect([...picks.keys()].sort()).toEqual(["a", "b", "c"]);
    for (const count of picks.values()) {
      expect(count).toBeGreaterThan(55);
      expect(count).toBeLessThan(145);
    }
  });
});

describe("deleting a question", () => {
  it("deletes a question that no match uses", async () => {
    const [{ _id }] = await ClassicQuestion.insertMany([classic(1)]);

    const res = await remove("classic", _id);

    expect(res.status).toBe(200);
    expect(await ClassicQuestion.exists({ _id })).toBeNull();
  });

  it("retires a question a running match uses, and the match plays on", async () => {
    const lobby = await createLobby({ type: "versus-classic" });
    await lobby.start();
    const { questionIds } = (await lobby.document()).gameState;

    const res = await remove("classic", questionIds[1]);

    expect(res.status).toBe(200);
    expect(await ClassicQuestion.findById(questionIds[1]).lean()).toMatchObject(
      { retired: true }
    );
    for (const player of lobby.players)
      await lobby.submit(player, await lobby.correctOption());
    // Everyone locks in, so the round closes without waiting for the clock.
    for (const player of lobby.players) await lobby.lock(player);
    for (const player of lobby.players) await lobby.advance(player);
    const { gameState } = await lobby.document();
    expect(gameState.round).toBe(2);
    expect(gameState.question._id).toEqual(questionIds[1]);
  });

  it("never draws the retired question for the next match", async () => {
    const lobby = await createLobby({
      type: "versus-classic",
      settings: { numQuestions: 3 }
    });
    await lobby.start();
    const [first] = (await lobby.document()).gameState.questionIds;
    await remove("classic", first);

    const { questionIds } = await draw({
      type: "classic",
      count: 10,
      difficulty: 5,
      categories: ["General"]
    });

    expect(questionIds.map(String)).not.toContain(String(first));
  });

  it("takes the answer of a deleted knowledge question out of the suggestions, retired or not", async () => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });
    await lobby.start();
    const [id] = (await lobby.document()).gameState.questionIds;
    const stored = await KnowledgeQuestion.findById(id).lean();
    await buildAnswerNames();
    expect(
      await AnswerName.countDocuments({ name: stored.correctOption })
    ).toBe(1);

    await remove("knowledge", id);

    expect(
      await AnswerName.countDocuments({ name: stored.correctOption })
    ).toBe(0);
    expect(await KnowledgeQuestion.exists({ _id: id })).not.toBeNull();
  });

  it("deleting twice at once removes the answer once and answers 404 to the second", async () => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });
    await lobby.start();
    const [id] = (await lobby.document()).gameState.questionIds;
    await KnowledgeQuestion.updateOne({ _id: id }, { correctOption: "Twice" });
    await KnowledgeQuestion.insertMany([knowledge("Twice")]);
    await buildAnswerNames();

    const responses = await concurrently(2, () => remove("knowledge", id));

    expect(responses.map((r) => r.status).sort()).toEqual([200, 404]);
    expect((await AnswerName.findOne({ name: "Twice" }).lean()).count).toBe(1);
  });

  it("does not approve a retired question", async () => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });
    await lobby.start();
    const [id] = (await lobby.document()).gameState.questionIds;
    await KnowledgeQuestion.updateOne({ _id: id }, { approved: false });
    await remove("knowledge", id);

    const res = await asAdmin(
      "put",
      `/api/questions/approve-knowledge/${id}`
    ).send({ difficulty: 1 });

    expect(res.status).toBe(404);
    expect((await KnowledgeQuestion.findById(id).lean()).approved).toBe(false);
  });
});

describe("purging retired questions", () => {
  it("deletes retired questions that no match uses and keeps the rest", async () => {
    const lobby = await createLobby({ type: "versus-classic" });
    await lobby.start();
    const [used] = (await lobby.document()).gameState.questionIds;
    await remove("classic", used);
    const [unused] = await ClassicQuestion.insertMany([
      classic(9, { retired: true })
    ]);
    const [live] = await ClassicQuestion.insertMany([classic(10)]);

    expect(await purgeRetiredQuestions()).toBe(1);

    expect(await ClassicQuestion.exists({ _id: unused._id })).toBeNull();
    expect(await ClassicQuestion.exists({ _id: used })).not.toBeNull();
    expect(await ClassicQuestion.exists({ _id: live._id })).not.toBeNull();
  });

  it("deletes a used question once its lobby is waiting again", async () => {
    const lobby = await createLobby({ type: "versus-classic" });
    await lobby.start();
    const [used] = (await lobby.document()).gameState.questionIds;
    await remove("classic", used);
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.phase": "LOBBY", "gameState.questionIds": [] } }
    );

    await purgeRetiredQuestions();

    expect(await ClassicQuestion.exists({ _id: used })).toBeNull();
  });
});

describe("the admin lists", () => {
  it("leave out a retired question, in the waiting queue and in search", async () => {
    await ClassicQuestion.insertMany([
      classic(1, { approved: false }),
      classic(2, { approved: false, retired: true }),
      classic(3, { approved: true }),
      classic(4, { approved: true, retired: true })
    ]);

    const queue = await asAdmin("get", "/api/questions/fetch-classic");
    const found = await asAdmin("get", "/api/questions/search-classic").query({
      searchQuery: "Classic"
    });

    expect(queue.body.questions.map((q) => q.question)).toEqual(["Classic 1?"]);
    expect(queue.body.total).toBe(1);
    expect(found.body.map((q) => q.question)).toEqual(["Classic 3?"]);
  });
});

describe("editing a question", () => {
  it("answers 404 for a retired question and leaves it as it was", async () => {
    const stored = await ClassicQuestion.create(classic(1, { retired: true }));

    const res = await asAdmin(
      "put",
      `/api/questions/update-classic/${stored._id}`
    ).send({ ...classic(1), question: "Edited?" });

    expect(res.status).toBe(404);
    expect((await ClassicQuestion.findById(stored._id).lean()).question).toBe(
      "Classic 1?"
    );
  });
});

describe.each(["fetch", "search"])("%s with an unknown type", (action) => {
  // The type is matched in its exact letter case, so another case is an unknown type too.
  it.each(["trivia", "Classic"])(
    "refuses %s as an invalid question type",
    async (type) => {
      const res = await asAdmin("get", `/api/questions/${action}-${type}`);

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Invalid question type/);
    }
  );
});

describe("the review queue's category list", () => {
  it("is sent for classic questions even when the bank is empty", async () => {
    await ClassicQuestion.deleteMany({});

    const res = await asAdmin("get", "/api/questions/fetch-classic");

    expect(res.body.categories).toEqual([]);
  });

  it("is not sent for knowledge questions", async () => {
    const res = await asAdmin("get", "/api/questions/fetch-knowledge");

    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty("categories");
  });
});
