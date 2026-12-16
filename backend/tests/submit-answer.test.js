import { afterEach, describe, expect, it, vi } from "vitest";
import { publicGameState } from "../game/publicState.js";
import Lobby from "../models/Lobby.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const playerStates = async (lobby) =>
  (await lobby.document()).gameState.playerStates;

const answers = async (lobby) => (await lobby.document()).gameState.answers;

const answer = (lobby, player, body) =>
  request
    .post(`/api/lobby/submit/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send(body);

const otherThan = (option) => (option === 1 ? 2 : 1);

// Moves the start of the round so the submit window opens or closes at a known moment.
const startedSecondsAgo = (lobby, seconds) => lobby.openedSecondsAgo(seconds);

async function startedVersus() {
  const lobby = await createLobby({ type: "versus-classic", members: 2 });
  await lobby.start();
  return { lobby, correct: await lobby.correctOption() };
}

describe("changing an answer", () => {
  it("scores the later answer when it replaces a wrong one before the round ends", async () => {
    const { lobby, correct } = await startedVersus();
    const [a, b] = lobby.players;

    await answer(lobby, a, { round: 1, option: otherThan(correct) });
    const first = (await answers(lobby))[a.username];
    const changed = await answer(lobby, a, { round: 1, option: correct });
    await answer(lobby, b, { round: 1, option: correct });
    await lobby.lockAll();

    expect(changed.status).toBe(200);
    const kept = (await answers(lobby))[a.username];
    expect(kept.option).toBe(correct);
    expect(kept.at.getTime()).toBeGreaterThanOrEqual(first.at.getTime());
    const state = (await playerStates(lobby))[a.username];
    expect(state.answerHistory[1]).toBe("correct");
    expect(state.score).toBeGreaterThan(0);
  });

  it("scores the later answer when it replaces a right one", async () => {
    const { lobby, correct } = await startedVersus();
    const [a, b] = lobby.players;

    await answer(lobby, a, { round: 1, option: correct });
    await answer(lobby, a, { round: 1, option: otherThan(correct) });
    await answer(lobby, b, { round: 1, option: correct });
    await lobby.lockAll();

    const state = (await playerStates(lobby))[a.username];
    expect(state.answerHistory[1]).toBe("wrong");
    expect(state.score).toBe(0);
  });

  it("treats the same answer again as already recorded and keeps its time", async () => {
    const { lobby } = await startedVersus();
    const [a] = lobby.players;
    await answer(lobby, a, { round: 1, option: 3 });
    const before = await lobby.document();

    const again = await answer(lobby, a, { round: 1, option: 3 });

    expect(again.status).toBe(200);
    expect(await lobby.document()).toEqual(before);
  });
});

describe("what an answer writes", () => {
  it("stores the answer only under gameState.answers", async () => {
    const { lobby } = await startedVersus();
    const [a] = lobby.players;

    await answer(lobby, a, { round: 1, option: 3 });

    const { gameState } = await lobby.document();
    expect(gameState.answers[a.username].option).toBe(3);
    for (const key of ["selectedOption", "submitted", "timeSubmitted"]) {
      expect(gameState.playerStates[a.username]).not.toHaveProperty(key);
    }
  });

  it("is forgotten when a game starts and when it moves to the next question", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    const [player] = lobby.players;
    const state = async () => (await lobby.document()).gameState;
    await lobby.start();
    expect((await state()).answers).toEqual({});

    await answer(lobby, player, { round: 1, option: 3 });
    const stored = await state();
    expect(Object.keys(stored.answers)).toEqual([player.username]);
    await lobby.lock(player);
    await lobby.advance(player);

    expect((await state()).answers).toEqual({});
  });
});

describe("a submit the database cannot take", () => {
  it("answers 500 naming the answer, not the lobby start", async () => {
    const { lobby, correct } = await startedVersus();
    const [a] = lobby.players;
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(Lobby, "findOneAndUpdate").mockImplementationOnce(() => {
      throw new Error("connection lost");
    });

    const res = await answer(lobby, a, { round: 1, option: correct });

    expect(res.status).toBe(500);
    expect(res.body.message).toBe("Error submitting answer.");
  });
});

describe("who may answer", () => {
  it("records the answer for the caller and ignores a user named in the body", async () => {
    const { lobby } = await startedVersus();
    const [a, b] = lobby.players;

    const res = await answer(lobby, a, {
      user: b.username,
      round: 1,
      option: 3
    });

    expect(res.status).toBe(200);
    expect(Object.keys(await answers(lobby))).toEqual([a.username]);
    const { playerStates: shown } = publicGameState(await lobby.document());
    expect(shown[a.username].submitted).toBe(true);
    expect(shown[b.username].submitted).toBe(false);
  });

  it("refuses someone who is not in the lobby and writes nothing", async () => {
    const { lobby } = await startedVersus();
    const outsider = await createUser();
    const before = await lobby.document();

    const res = await answer(lobby, outsider, {
      user: outsider.username,
      round: 1,
      option: 3
    });

    expect(res.status).toBe(404);
    expect(await lobby.document()).toEqual(before);
  });

  it("answers 409 and writes nothing while the lobby is waiting", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    const before = await lobby.document();

    const res = await answer(lobby, lobby.players[1], { round: 1, option: 3 });

    expect(res.status).toBe(409);
    expect(await lobby.document()).toEqual(before);
  });
});

describe("which round an answer counts for", () => {
  it("is refused for another round, with nothing written", async () => {
    const { lobby } = await startedVersus();
    const before = await lobby.document();

    const res = await answer(lobby, lobby.players[0], { round: 2, option: 3 });

    expect(res.status).toBe(409);
    expect(await lobby.document()).toEqual(before);
  });

  it("is refused for the previous round once the lobby moved on", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    const [player] = lobby.players;
    await lobby.start();
    await answer(lobby, player, { round: 1, option: 3 });
    await lobby.lock(player);
    await lobby.advance(player);

    const res = await answer(lobby, player, { round: 1, option: 4 });

    expect(res.status).toBe(409);
    expect(await answers(lobby)).toEqual({});
  });

  it("is taken for the open round when an older client sends no round", async () => {
    const { lobby } = await startedVersus();
    const [a] = lobby.players;

    const res = await answer(lobby, a, { user: a.username, option: 3 });

    expect(res.status).toBe(200);
    expect((await answers(lobby))[a.username].option).toBe(3);
  });
});

describe("until when an answer counts", () => {
  afterEach(() => vi.useRealTimers());

  it("is accepted inside the time limit plus its grace and refused after", async () => {
    const { lobby } = await startedVersus();
    const [a, b] = lobby.players;
    const { lastUpdate } = (await lobby.document()).gameState;
    vi.useFakeTimers({ toFake: ["Date"] });

    vi.setSystemTime(lastUpdate.getTime() + 60_200); // 60 s limit + 0.5 s grace
    const inside = await answer(lobby, a, { round: 1, option: 3 });
    vi.setSystemTime(lastUpdate.getTime() + 61_000);
    const after = await answer(lobby, b, { round: 1, option: 3 });

    expect([inside.status, after.status]).toEqual([200, 409]);
    expect(Object.keys(await answers(lobby))).toEqual([a.username]);
  });

  it("is refused once revealed when it differs, and recorded when it is the same", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;
    const correct = await lobby.correctOption();
    await answer(lobby, player, { round: 1, option: correct });
    await lobby.lock(player);
    const before = await lobby.document();

    const changed = await answer(lobby, player, {
      round: 1,
      option: otherThan(correct)
    });
    const same = await answer(lobby, player, { round: 1, option: correct });

    expect([changed.status, same.status]).toEqual([409, 200]);
    expect(await lobby.document()).toEqual(before);
  });

  it("leaves a player who skips a round with no answer in it", async () => {
    const { lobby, correct } = await startedVersus();
    const [a, b] = lobby.players;
    await answer(lobby, a, { round: 1, option: correct });
    await answer(lobby, b, { round: 1, option: correct });
    await lobby.lockAll();
    const afterRoundOne = (await playerStates(lobby))[a.username].score;
    await lobby.advance(a);
    await lobby.advance(b);

    await answer(lobby, b, { round: 2, option: await lobby.correctOption() });
    await startedSecondsAgo(lobby, 120);
    await lobby.closeDue();

    expect((await playerStates(lobby))[a.username]).toMatchObject({
      score: afterRoundOne,
      correctScore: 0,
      answerHistory: { 1: "correct", 2: "missing" }
    });
  });
});

describe("answer validation", () => {
  it.each([
    ["an option past the last", 5],
    ["option zero", 0],
    ["a negative option", -1],
    ["a fractional option", 2.5],
    ["an option sent as text", "2"],
    ["a missing option", undefined],
    ["null", null]
  ])("rejects %s for a classic game", async (_label, option) => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const before = await lobby.document();

    const res = await answer(lobby, lobby.players[0], { round: 1, option });

    expect(res.status).toBe(400);
    expect(await lobby.document()).toEqual(before);
  });

  it.each([
    ["101 characters", "x".repeat(101)],
    ["only spaces", "   "],
    ["nothing", ""],
    ["a number", 3],
    ["an object", { $ne: "" }]
  ])("rejects an answer of %s for a knowledge game", async (_label, option) => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });
    await lobby.start();
    const before = await lobby.document();

    const res = await answer(lobby, lobby.players[0], { round: 1, option });

    expect(res.status).toBe(400);
    expect(await lobby.document()).toEqual(before);
  });

  it.each([
    ["  Doge  ", "Doge"],
    ["x".repeat(100), "x".repeat(100)]
  ])("keeps the knowledge answer %j as %j", async (sent, kept) => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });
    await lobby.start();
    const [player] = lobby.players;

    const res = await answer(lobby, player, { round: 1, option: sent });

    expect(res.status).toBe(200);
    expect((await answers(lobby))[player.username].option).toBe(kept);
  });

  it.each([0, 1.5, "1", null])("rejects the round %j", async (round) => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();

    const res = await answer(lobby, lobby.players[0], { round, option: 1 });

    expect(res.status).toBe(400);
  });

  it("refuses a classic answer in a knowledge game and the reverse", async () => {
    const knowledge = await createLobby({ type: "solo-knowledge", members: 1 });
    await knowledge.start();
    const classic = await createLobby({ type: "solo-classic", members: 1 });
    await classic.start();

    const number = await answer(knowledge, knowledge.players[0], {
      round: 1,
      option: 3
    });
    const text = await answer(classic, classic.players[0], {
      round: 1,
      option: "Doge"
    });

    expect([number.status, text.status]).toEqual([400, 400]);
  });
});
