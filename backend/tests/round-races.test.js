import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { tick } from "../game/clock.js";
import { interleave } from "./helpers/interleave.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";

afterEach(() => vi.restoreAllMocks());

// Async, so the request is sent at once instead of when the result is first awaited.
const answer = async (lobby, player, body) =>
  await request
    .post(`/api/lobby/submit/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send(body);

const startLobby = (lobby) =>
  request
    .post(`/api/lobby/startlobby/${lobby.lobbyId}`)
    .set("Cookie", lobby.host.cookie);

const startedSecondsAgo = (lobby, seconds) => lobby.openedSecondsAgo(seconds);

// Waits until the database holds `option` as the player's answer.
async function storedAnswer(lobby, player, option) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const { gameState } = await lobby.document();
    if (gameState.answers[player.username]?.option === option) return;
  }
  throw new Error("the answer was never stored");
}

const writesReveal = (_filter, update) =>
  update.$set?.["gameState.answerRevealed"] === true;

describe("an answer that lands while the round is being revealed", () => {
  it.each(["versus-classic", "coop-classic"])(
    "is kept by the timer close of a %s round",
    async (type) => {
      const lobby = await createLobby({ type, members: 2 });
      await lobby.start();
      const [a, b] = lobby.players;
      const correct = await lobby.correctOption();
      // The round opened 30 s ago: its close is 30 s away and an answer counts; the close is
      // run for that moment.
      await startedSecondsAgo(lobby, 30);
      const { closeAt } = (await lobby.document()).gameState;
      interleave("findOne", {
        matches: () => true,
        after: true,
        during: () => answer(lobby, b, { round: 1, option: correct })
      });

      await tick(lobby.lobbyId, closeAt);

      const { gameState } = await lobby.document();
      expect(gameState.answerRevealed).toBe(true);
      expect(gameState.answers[b.username].option).toBe(correct);
      expect(gameState.playerStates[b.username].answerHistory[1]).toBe(
        "correct"
      );
      expect(gameState.playerStates[a.username].answerHistory[1]).toBe(
        "missing"
      );
    }
  );

  it("is the one scored when it replaces another answer just before the scoring write", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    await lobby.start();
    const [a] = lobby.players;
    const correct = await lobby.correctOption();
    await answer(lobby, a, { round: 1, option: correct === 1 ? 2 : 1 });
    await startedSecondsAgo(lobby, 30);
    const { closeAt } = (await lobby.document()).gameState;
    const real = Lobby.collection.findOneAndUpdate.bind(Lobby.collection);
    let first = true;
    let changedByA;
    vi.spyOn(Lobby.collection, "findOneAndUpdate").mockImplementation(
      async (...args) => {
        if (!writesReveal(...args) || !first) return real(...args);
        first = false;
        changedByA = answer(lobby, a, { round: 1, option: correct });
        await storedAnswer(lobby, a, correct);
        return real(...args);
      }
    );

    await tick(lobby.lobbyId, closeAt);
    const res = await changedByA;

    expect(res.status).toBe(200);
    const { gameState } = await lobby.document();
    expect(gameState.answers[a.username].option).toBe(correct);
    const state = gameState.playerStates[a.username];
    expect(state.answerHistory[1]).toBe("correct");
    expect(state.score).toBe(state.correctScore);
    expect(state.correctScore).toBeGreaterThanOrEqual(40);
  });
});

describe("a start that is not the first", () => {
  it("answers 409 and leaves the started game as the first start made it", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    let startedBySecond;
    let second;
    interleave("findOneAndUpdate", {
      matches: (_filter, update) => update.$set?.status === "in-progress",
      during: async () => {
        second = await startLobby(lobby);
        startedBySecond = await lobby.document();
      }
    });

    const first = await startLobby(lobby);

    expect([second.status, first.status]).toEqual([200, 409]);
    expect(await lobby.document()).toEqual(startedBySecond);
  });

  it("answers 409 and starts nothing when the settings changed since they were read", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    const settings = (await lobby.document()).gameSettings;
    interleave("findOneAndUpdate", {
      matches: (_filter, update) => update.$set?.status === "in-progress",
      during: () =>
        request
          .post(`/api/lobby/updateSettings/${lobby.lobbyId}`)
          .set("Cookie", lobby.host.cookie)
          .send({ gameSettings: { ...settings, numQuestions: 4 } })
    });

    const res = await startLobby(lobby);

    expect(res.status).toBe(409);
    const stored = await lobby.document();
    expect(stored.status).toBe("waiting");
    expect(stored.gameSettings.numQuestions).toBe(4);
  });
});

describe("a database error while explaining a refused answer", () => {
  it("is answered as a JSON error", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(Lobby.collection, "findOne").mockRejectedValueOnce(
      new Error("database down")
    );

    const res = await answer(lobby, lobby.players[0], { round: 1, option: 3 });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: expect.any(String) });
  });
});

// Usernames made of digits sort ahead of the others in a JavaScript object, but a stored document
// keeps the order its fields were written in.
describe.each([
  ["a name and a number", ["alphauser", "123456"]],
  ["two numbers in descending order", ["20000", "10000"]]
])("a round whose players are %s", (_label, [first, second]) => {
  it("is revealed by the last answer", async () => {
    const lobby = await createLobby({
      type: "versus-classic",
      members: 2,
      usernames: [first, second]
    });
    await lobby.start();
    const correct = await lobby.correctOption();

    const responses = [];
    for (const player of lobby.players) {
      responses.push(
        await answer(lobby, player, { round: 1, option: correct })
      );
    }
    const [, closing] = await Promise.all([
      lobby.lock(lobby.players[0]),
      lobby.lock(lobby.players[1])
    ]);

    expect(responses.map((res) => res.status)).toEqual([200, 200]);
    expect(closing.status).toBe(200);
    expect((await lobby.document()).gameState.answerRevealed).toBe(true);
  });

  it("is revealed when the time is up", async () => {
    const lobby = await createLobby({
      type: "versus-classic",
      members: 3,
      usernames: [first, second, "zuluuser"]
    });
    await lobby.start();
    const correct = await lobby.correctOption();
    const [one, two, silent] = lobby.players;
    await answer(lobby, one, { round: 1, option: correct });
    await answer(lobby, two, { round: 1, option: correct });
    await startedSecondsAgo(lobby, 61);

    await lobby.closeDue();

    const { gameState } = await lobby.document();
    expect(gameState.answerRevealed).toBe(true);
    expect(gameState.playerStates[silent.username].answerHistory[1]).toBe(
      "missing"
    );
    expect(gameState.playerStates[one.username].answerHistory[1]).toBe(
      "correct"
    );
  });
});
