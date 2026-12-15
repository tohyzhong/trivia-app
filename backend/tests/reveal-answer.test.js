import { describe, expect, it } from "vitest";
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
// and the server's close due.
async function timedOutRound(type) {
  const lobby = await createLobby({ type, members: 2 });
  await lobby.start();
  await lobby.submit(lobby.players[0], await lobby.correctOption());
  const { timePerQuestion } = (await lobby.document()).gameSettings;
  await lobby.openedSecondsAgo(timePerQuestion + 1);
  socketFake.emitted.length = 0;
  return lobby;
}

describe.each(["versus-classic", "coop-classic"])(
  "the close of a timed-out %s round",
  (type) => {
    it("scores and announces once when two ticks run at the same moment", async () => {
      const lobby = await timedOutRound(type);

      await concurrently(2, () => lobby.closeDue());

      const { gameState } = await lobby.document();
      expect(gameState.answerRevealed).toBe(true);
      expect(stateFrames()).toHaveLength(1);
      // The round's points are in the score once, not twice (no streak in a first round).
      const { total, round } = pointsOf(gameState, lobby.players[0]);
      expect(round).toBeGreaterThanOrEqual(40);
      expect(total).toBe(round);
    });

    it("changes nothing when the round is already closed", async () => {
      const lobby = await timedOutRound(type);
      await lobby.closeDue();
      const closed = await lobby.document();
      socketFake.emitted.length = 0;

      await lobby.closeDue();

      expect(await lobby.document()).toEqual(closed);
      expect(stateFrames()).toHaveLength(0);
    });
  }
);

describe("a tick of a round that is not due", () => {
  it("leaves the round to the server clock while its time runs", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    await lobby.start();
    const before = await lobby.document();

    await lobby.closeDue();

    expect(await lobby.document()).toEqual(before);
  });
});
