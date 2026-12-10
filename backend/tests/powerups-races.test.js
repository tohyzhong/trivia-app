import { afterEach, describe, expect, it, vi } from "vitest";
import { tick } from "../game/clock.js";
import { fakedRound, stateOf } from "./helpers/clockFixtures.js";
import { writeLobby } from "../game/transition.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { interleave } from "./helpers/interleave.js";
import {
  afterFirstProfileWrite,
  give,
  setTime,
  use
} from "./helpers/powerups.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function answeredRound() {
  const { lobby, openedAt } = await fakedRound({ members: 2 });
  const [player, rival] = lobby.players;
  const option = await lobby.correctOption();
  setTime(openedAt, 6);
  await lobby.submit(player, option);
  return { lobby, openedAt, player, rival, option };
}

// 100 * exp(-0.8 * (6 - 3) / (30 - 3)) = 91.49, so 91 for an answer at 6 s of a 30 s round.
const AT_SIX_SECONDS = 91;

describe("a power-up and the close of the round", () => {
  it("never doubles the points of a player with no stock whose use meets the close", async () => {
    const { lobby, player } = await answeredRound();
    await give(player, {});
    const { closeAt } = await stateOf(lobby);
    afterFirstProfileWrite(() => tick(lobby.lobbyId, closeAt));

    const res = await use(lobby, player, "Double Points");

    expect(res.status).toBe(400);
    const { playerStates, phase } = await stateOf(lobby);
    expect(phase).toBe("CLOSED");
    expect(playerStates[player.username].correctScore).toBe(AT_SIX_SECONDS);
  });
});

describe("the early close on the last lock", () => {
  it("still closes the round when another write of the lobby lands just before it", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [first, second] = lobby.players;
    const option = await lobby.correctOption();
    await lobby.submit(first, option);
    await lobby.submit(second, option);
    await lobby.lock(first);
    // A power-up announcement lands between the last lock and the close it triggers.
    interleave("findOneAndUpdate", {
      matches: (filter) =>
        filter.lobbyId === lobby.lobbyId &&
        filter[`gameState.answers.${second.username}`] !== undefined,
      after: true,
      during: () =>
        writeLobby(
          { lobbyId: lobby.lobbyId },
          { $set: { lastActivity: new Date() } }
        )
    });

    const res = await lobby.lock(second);

    expect(res.status).toBe(200);
    expect((await stateOf(lobby)).phase).toBe("CLOSED");
  });
});
