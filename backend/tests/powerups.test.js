import { afterEach, describe, expect, it, vi } from "vitest";
import { stateOf } from "./helpers/clockFixtures.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { NONE, give, stockOf, use } from "./helpers/powerups.js";

afterEach(() => vi.useRealTimers());

const statuses = (responses) => responses.map((res) => res.status).sort();

// The round's clock and every player's marks, without the write counter.
const roundOf = async (lobby) => {
  const state = await stateOf(lobby);
  delete state.v;
  return state;
};

describe("a power-up is charged once", () => {
  it("lets a teammate use a Hint Boost of their own", async () => {
    const lobby = await createLobby({ type: "coop-classic", members: 2 });
    await lobby.start();
    for (const player of lobby.players) await give(player, { hintBoosts: 1 });

    const responses = await Promise.all(
      lobby.players.map((player) => use(lobby, player, "Hint Boost"))
    );

    expect(statuses(responses)).toEqual([200, 200]);
  });
});

describe("a power-up with no stock", () => {
  it.each(["Hint Boost", "Add Time", "Double Points"])(
    "answers 400 to %s, leaves the round as it was and can be used once stock arrives",
    async (name) => {
      const lobby = await createLobby({ members: 2 });
      const [player] = lobby.players;
      await lobby.start();
      await give(player, {});
      const before = await roundOf(lobby);

      const refused = await use(lobby, player, name);

      expect(refused.status).toBe(400);
      expect(await roundOf(lobby)).toEqual(before);
      expect(await stockOf(player)).toEqual(NONE);

      await give(player, { hintBoosts: 1, addTimes: 1, doublePoints: 1 });
      expect((await use(lobby, player, name)).status).toBe(200);
    }
  );

  it("answers 400 to a team power-up with no stock and leaves the team's clock as it was", async () => {
    const lobby = await createLobby({ type: "coop-classic", members: 2 });
    const [player, teammate] = lobby.players;
    await lobby.start();
    await give(player, {});
    const before = await roundOf(lobby);

    expect((await use(lobby, player, "Add Time")).status).toBe(400);

    expect(await roundOf(lobby)).toEqual(before);
    await give(teammate, { addTimes: 1 });
    expect((await use(lobby, teammate, "Add Time")).status).toBe(200);
  });
});

describe("a Hint Boost in a knowledge match", () => {
  const knowledgeRound = async () => {
    const lobby = await createLobby({ type: "versus-knowledge", members: 2 });
    await lobby.start();
    return { lobby, player: lobby.players[0] };
  };
  const markOf = async (lobby, player) =>
    (await stateOf(lobby)).playerStates[player.username].powerups["Hint Boost"];

  it("answers 400 with no stock and leaves the hint unused", async () => {
    const { lobby, player } = await knowledgeRound();
    await give(player, {});

    const res = await use(lobby, player, "Hint Boost");

    expect(res.status).toBe(400);
    expect(await markOf(lobby, player)).toEqual([]);
  });
});
