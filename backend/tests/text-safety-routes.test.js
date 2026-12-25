import { beforeEach, describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Lobby from "../models/Lobby.js";
import User from "../models/User.js";
import fixture from "../../test-fixtures/text-safety.json" with { type: "json" };
import { SEEDED_PICTURE, storedPicture } from "./helpers/pictures.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { RIGHTS } from "./helpers/rights.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

beforeEach(() => storedPicture());

// A slur from the shared fixture: the entries are named by position, never printed here.
const blocked = fixture.blocked.find((entry) => entry.expected).input;
const hiddenBlocked = fixture.blocked.find(
  (entry) => entry.expected && entry.input.includes("\u200B")
).input;
// Ordinary text the block list must not refuse: the fixture's clean rows that read as answers.
const ordinaryText = ["Dick Van Dyke", "Fagin", "ABO blood group"];
const mild = "what the fuck";

const settings = {
  name: "Test lobby",
  numQuestions: 5,
  timePerQuestion: 20,
  difficulty: 2,
  publicVisible: true
};
const settingsByRoute = {
  "/api/lobby": { ...settings, categories: ["General"] },
  "/api/knowledgelobby": { ...settings, community: true }
};

beforeEach(async () => {
  await createUser({ username: "basic_user" });
  await ClassicQuestion.create({
    question: "Question?",
    options: ["A", "B", "C", "D"],
    correctOption: 1,
    explanation: "Because.",
    category: "General",
    difficulty: 1,
    approved: true
  });
});

describe("lobby names", () => {
  const gameTypes = {
    "/api/lobby": "solo-classic",
    "/api/knowledgelobby": "solo-knowledge"
  };
  const saveName = async (route, name) => {
    const host = await createUser();
    const created = await request
      .post(`${route}/create`)
      .set("Cookie", host.cookie)
      .send({ gameType: gameTypes[route] });
    const res = await request
      .post(`${route}/updateSettings/${created.body.lobbyId}`)
      .set("Cookie", host.cookie)
      .send({ gameSettings: { ...settingsByRoute[route], name } });
    const stored = await Lobby.collection.findOne({
      lobbyId: created.body.lobbyId
    });
    return { res, stored: stored.gameSettings.name };
  };

  describe.each(Object.keys(gameTypes))("%s", (route) => {
    it("refuses a block-list name with 400", async () => {
      const { res, stored } = await saveName(route, `My ${blocked} room`);

      expect(res.status).toBe(400);
      expect(stored).not.toContain(blocked);
    });

    it("stores a mildly profane name as written", async () => {
      const name = `${mild} room`;
      const { res, stored } = await saveName(route, name);

      expect(res.status).toBe(200);
      expect(stored).toBe(name);
    });
  });
});

describe("question submissions", () => {
  const classic = {
    question: "What is a country?",
    options: ["Berlin", "France", "Madrid", "Rome"],
    correctOption: 2,
    explanation: "The rest are cities.",
    category: "Community",
    difficulty: 3
  };
  const submitClassic = (body) =>
    request
      .post("/api/questions/request")
      .set("Cookie", fixtures.basic.cookie)
      .send({ ...classic, ...body });

  it.each([
    ["question", { question: `Is ${blocked} a word?` }],
    ["an option", { options: ["Berlin", blocked, "Madrid", "Rome"] }],
    ["explanation", { explanation: `Because ${blocked}.` }]
  ])("refuses a classic submission with a block-list %s", async (_, body) => {
    const res = await submitClassic(body);

    expect(res.status).toBe(400);
    expect(await ClassicQuestion.countDocuments({ approved: false })).toBe(0);
  });

  it("stores a classic submission with mild profanity as written", async () => {
    const res = await submitClassic({ explanation: mild });

    expect(res.status).toBe(201);
    const stored = await ClassicQuestion.findOne({ approved: false });
    expect(stored.explanation).toBe(mild);
  });

  it("stores a classic submission with ordinary text the old list refused", async () => {
    const question = "Which blood group system has A, B, AB and O? ABO";
    const res = await submitClassic({ question });

    expect(res.status).toBe(201);
    expect(
      (await ClassicQuestion.findOne({ approved: false })).question
    ).toContain(question);
  });

  const knowledge = {
    question: SEEDED_PICTURE,
    answer: "Doge",
    difficulty: 2,
    rights: RIGHTS
  };
  const submitKnowledge = (body) =>
    request
      .post("/api/questions/requestknowledge")
      .set("Cookie", fixtures.basic.cookie)
      .send({ ...knowledge, ...body });

  it("refuses a knowledge submission with a block-list answer", async () => {
    const res = await submitKnowledge({ answer: blocked });

    expect(res.status).toBe(400);
    expect(await KnowledgeQuestion.countDocuments({ approved: false })).toBe(0);
  });

  it("stores a knowledge submission with a mildly profane answer as written", async () => {
    const res = await submitKnowledge({ answer: mild });

    expect(res.status).toBe(201);
    expect(
      (await KnowledgeQuestion.findOne({ approved: false })).correctOption
    ).toBe(mild);
  });
});

describe("knowledge typed answers", () => {
  const answer = (lobby, option) =>
    request
      .post(`/api/lobby/submit/${lobby.lobbyId}`)
      .set("Cookie", lobby.players[0].cookie)
      .send({ round: 1, option });
  const stored = async (lobby) =>
    (await lobby.document()).gameState.answers[lobby.players[0].username];

  it("refuses a block-list answer with 400 and stores nothing", async () => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });
    await lobby.start();

    const res = await answer(lobby, blocked);

    expect(res.status).toBe(400);
    expect(await stored(lobby)).toBeUndefined();
  });

  it("stores a mildly profane answer as written", async () => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });
    await lobby.start();

    const res = await answer(lobby, mild);

    expect(res.status).toBe(200);
    expect((await stored(lobby)).option).toBe(mild);
  });

  it("refuses a block-list answer hidden behind an invisible character", async () => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });
    await lobby.start();

    const res = await answer(lobby, hiddenBlocked);

    expect(res.status).toBe(400);
    expect(await stored(lobby)).toBeUndefined();
  });

  it.each(ordinaryText)("stores the ordinary answer %j", async (text) => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });
    await lobby.start();

    const res = await answer(lobby, text);

    expect(res.status).toBe(200);
    expect((await stored(lobby)).option).toBe(text);
  });
});

describe("chat messages", () => {
  const send = (lobby, message) =>
    request
      .post(`/api/lobby/chat/${lobby.lobbyId}`)
      .set("Cookie", lobby.players[0].cookie)
      .send({ message });
  const lines = async (lobby) =>
    (await Lobby.collection.findOne({ lobbyId: lobby.lobbyId })).chatMessages;

  it.each([
    ["a block-list word", blocked],
    ["a block-list word behind an invisible character", hiddenBlocked]
  ])("refuses %s with 400 and stores nothing", async (_, message) => {
    const lobby = await createLobby({ members: 2 });
    const before = (await lines(lobby)).length;

    const res = await send(lobby, message);

    expect(res.status).toBe(400);
    expect(await lines(lobby)).toHaveLength(before);
  });

  it("stores mild profanity as written", async () => {
    const lobby = await createLobby({ members: 2 });

    const res = await send(lobby, mild);

    expect(res.status).toBe(200);
    expect((await lines(lobby)).at(-1).message).toBe(mild);
  });
});

describe("usernames at signup", () => {
  const register = (username) =>
    request.post("/api/auth/register").send({
      email: "new@example.com",
      username,
      password: "Testpassword123"
    });

  it.each([
    ["a block-list name", blocked],
    ["a mildly profane name", "fuckface"]
  ])("refuses %s with 400", async (_, username) => {
    const res = await register(username);

    expect(res.status).toBe(400);
    expect(res.body.errors[0].msg).toBe("Username contains profanities.");
    expect(await User.countDocuments({ username })).toBe(0);
  });

  it("accepts a clean name", async () => {
    expect((await register("Harambe99")).status).toBe(201);
  });
});
