import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import { concurrently } from "./helpers/concurrently.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";

const stateFrames = () =>
  socketFake.emitted.filter((frame) => frame.event === "updateState");

// The points a revealed round gave: the player's own in a versus game, the team's in co-op.
function pointsOf({ playerStates, team }, player) {
  if (team) return { total: team.teamScore, round: team.teamCorrectScore };
  const state = playerStates[player.username];
  return { total: state.score, round: state.correctScore };
}

// A round in which the first player answered correctly and the second did not, with the time up
// but still inside the grace that lets an answer score.
async function timedOutRound(type) {
  const lobby = await createLobby({ type, members: 2 });
  await lobby.start();
  await lobby.submit(lobby.players[0], await lobby.correctOption());
  const { timePerQuestion } = (await lobby.document()).gameSettings;
  await Lobby.collection.updateOne(
    { lobbyId: lobby.lobbyId },
    {
      $set: {
        "gameState.lastUpdate": new Date(Date.now() - timePerQuestion * 1000)
      }
    }
  );
  socketFake.emitted.length = 0;
  return lobby;
}

describe.each(["versus-classic", "coop-classic"])(
  "a reveal of a timed-out %s round",
  (type) => {
    it("answers 200 to every client that reveals at the same moment, and scores and announces once", async () => {
      const lobby = await timedOutRound(type);

      const responses = await concurrently(2, async (i) =>
        lobby.reveal(lobby.players[i])
      );

      expect(responses.map((res) => res.status)).toEqual([200, 200]);
      const { gameState } = await lobby.document();
      expect(gameState.answerRevealed).toBe(true);
      expect(stateFrames()).toHaveLength(1);
      // The round's points are in the score once, not twice (no streak in a first round).
      const { total, round } = pointsOf(gameState, lobby.players[0]);
      expect(round).toBeGreaterThanOrEqual(40);
      expect(total).toBe(round);
    });

    it("answers 200 and changes nothing when the round is already revealed", async () => {
      const lobby = await timedOutRound(type);
      const first = await lobby.reveal(lobby.players[0]);
      const revealed = await lobby.document();
      socketFake.emitted.length = 0;

      const again = await lobby.reveal(lobby.players[1]);

      expect(again.status).toBe(200);
      expect(again.body).toEqual(first.body);
      expect(await lobby.document()).toEqual(revealed);
      expect(stateFrames()).toHaveLength(0);
    });
  }
);

describe("a reveal of a round that is not open for it", () => {
  it("is still refused as too early while the time of the round runs", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    await lobby.start();

    const res = await lobby.reveal(lobby.players[0]);

    expect(res.status).toBe(403);
    expect((await lobby.document()).gameState.answerRevealed).toBe(false);
  });
});
