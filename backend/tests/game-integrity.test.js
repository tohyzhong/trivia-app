import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import { concurrently, holdWritesUntilReads } from "./helpers/concurrently.js";
import { createLobby } from "./helpers/lobbyBuilder.js";

const playerStates = async (lobby) =>
  (await lobby.document()).gameState.playerStates;

// Same builder as the known-defect tests below: these pass today and show the setup works.
describe("game setup", () => {
  it("scores a first correct answer", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;

    await lobby.submit(player, await lobby.correctOption());

    expect((await playerStates(lobby))[player.username].score).toBeGreaterThan(
      0
    );
  });

  it("records two sequential submits from different players", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    await lobby.start();
    const correct = await lobby.correctOption();

    for (const player of lobby.players) await lobby.submit(player, correct);

    const states = await playerStates(lobby);
    expect(lobby.players.map((p) => states[p.username].submitted)).toEqual([
      true,
      true
    ]);
  });

  it("starts a knowledge lobby with a knowledge question", async () => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });
    await lobby.start();

    const { status, gameState } = await lobby.document();
    expect(status).toBe("in-progress");
    expect(gameState.question.correctOption).toMatch(/^Meme \d$/);
  });
});

describe("game integrity", () => {
  // Defect: every repeated submit of the same answer adds the round score again.
  it.fails(
    "scores a round once however often the same answer is submitted",
    async () => {
      const lobby = await createLobby({ type: "solo-classic", members: 1 });
      await lobby.start();
      const [player] = lobby.players;
      const correct = await lobby.correctOption();
      const scoreOf = async () =>
        (await playerStates(lobby))[player.username].score;

      await lobby.submit(player, correct);
      const afterFirst = await scoreOf();

      for (let repeat = 0; repeat < 4; repeat++) {
        await lobby.submit(player, correct);
      }
      expect(await scoreOf()).toBe(afterFirst);
    }
  );

  // Defect: two overlapping submits both answer 200, but the later write replaces the other player's
  // state. The hold makes both requests read the lobby before either writes, so the overlap is certain.
  it.fails(
    "keeps both answers when two players submit at the same moment",
    async () => {
      const lobby = await createLobby({ type: "versus-classic", members: 2 });
      await lobby.start();
      const correct = await lobby.correctOption();

      const release = holdWritesUntilReads(Lobby.collection, 2);
      let responses;
      try {
        responses = await concurrently(2, (i) =>
          lobby.submit(lobby.players[i], correct)
        );
      } finally {
        release();
      }
      expect(responses.map((res) => res.status)).toEqual([200, 200]);

      const states = await playerStates(lobby);
      expect(lobby.players.map((p) => states[p.username].submitted)).toEqual([
        true,
        true
      ]);
    }
  );
});
