import { describe, expect, it, vi } from "vitest";
import { concurrently } from "./helpers/concurrently.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";

const playerStates = async (lobby) =>
  (await lobby.document()).gameState.playerStates;

const answers = async (lobby) => (await lobby.document()).gameState.answers;

const answer = (lobby, player, body) =>
  request
    .post(`/api/lobby/submit/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send(body);

const otherThan = (option) => (option === 1 ? 2 : 1);

describe("game setup", () => {
  it("scores a first correct answer", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;

    await lobby.submit(player, await lobby.correctOption());
    await lobby.lock(player);

    expect((await playerStates(lobby))[player.username].score).toBeGreaterThan(
      0
    );
  });

  it("records two sequential submits from different players", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    await lobby.start();
    const correct = await lobby.correctOption();

    for (const player of lobby.players) await lobby.submit(player, correct);

    expect(Object.keys(await answers(lobby)).sort()).toEqual(
      lobby.players.map((p) => p.username).sort()
    );
  });

  it("starts a knowledge lobby with a knowledge question", async () => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });
    await lobby.start();

    const { status, gameState } = await lobby.document();
    expect(status).toBe("in-progress");
    expect(gameState.question.correctOption).toMatch(/^Meme \d$/);
  });
});

describe("repeated answers", () => {
  it("score a round once however often the same answer is submitted", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;
    const correct = await lobby.correctOption();
    const scoreOf = async () =>
      (await playerStates(lobby))[player.username].score;

    await lobby.submit(player, correct);
    await lobby.lock(player);
    const afterFirst = await scoreOf();

    for (let repeat = 0; repeat < 4; repeat++) {
      const res = await lobby.submit(player, correct);
      expect(res.status).toBe(200);
    }
    expect(afterFirst).toBeGreaterThan(0);
    expect(await scoreOf()).toBe(afterFirst);
  });

  it("score a round once when the same answer arrives five times at once", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;
    const correct = await lobby.correctOption();

    const responses = await concurrently(5, () =>
      answer(lobby, player, { round: 1, option: correct })
    );

    expect(responses.map((res) => res.status)).toEqual([
      200, 200, 200, 200, 200
    ]);
    await lobby.lock(player);
    const state = (await playerStates(lobby))[player.username];
    expect(state.score).toBe(state.correctScore);
    expect(state.correctScore).toBeGreaterThanOrEqual(40);
  });
});

describe("simultaneous answers", () => {
  it("are both kept when two players submit at the same moment", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    await lobby.start();
    const correct = await lobby.correctOption();

    const responses = await concurrently(2, (i) =>
      lobby.submit(lobby.players[i], correct)
    );
    expect(responses.map((res) => res.status)).toEqual([200, 200]);

    expect(Object.keys(await answers(lobby)).sort()).toEqual(
      lobby.players.map((p) => p.username).sort()
    );
  });

  it("are all kept and the round is scored once when four players submit at once", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 4 });
    await lobby.start();
    const correct = await lobby.correctOption();

    const responses = await concurrently(4, (i) =>
      answer(lobby, lobby.players[i], { round: 1, option: correct })
    );

    expect(responses.map((res) => res.status)).toEqual([200, 200, 200, 200]);
    await lobby.lockAll();
    const { gameState } = await lobby.document();
    expect(Object.keys(gameState.answers).sort()).toEqual(
      lobby.players.map((p) => p.username).sort()
    );
    expect(gameState.answerRevealed).toBe(true);
    for (const { username } of lobby.players) {
      const state = gameState.playerStates[username];
      expect(state.correctScore).toBeGreaterThanOrEqual(40);
      expect(state.score).toBe(state.correctScore);
    }
  });

  it("score the answer that is kept when one player sends two different answers at once", async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const lobby = await createLobby({ type: "solo-classic", members: 1 });
      await lobby.start();
      const [player] = lobby.players;
      const correct = await lobby.correctOption();
      const options = [correct, otherThan(correct)];

      // The same server time for both answers: only the option tells them apart.
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        await concurrently(2, (i) =>
          answer(lobby, player, { round: 1, option: options[i] })
        );
      } finally {
        vi.useRealTimers();
      }
      await lobby.lock(player);

      const kept = (await answers(lobby))[player.username].option;
      const state = (await playerStates(lobby))[player.username];
      expect(state.answerHistory[1]).toBe(
        kept === correct ? "correct" : "wrong"
      );
      expect(state.score === 0).toBe(kept !== correct);
    }
  });
});
