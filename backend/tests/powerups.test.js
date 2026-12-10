import { afterEach, describe, expect, it, vi } from "vitest";
import { tick } from "../game/clock.js";
import {
  LIMIT_SECONDS,
  after,
  fakedRound,
  stateOf
} from "./helpers/clockFixtures.js";
import { concurrently } from "./helpers/concurrently.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { NONE, give, setTime, stockOf, use } from "./helpers/powerups.js";

afterEach(() => vi.useRealTimers());

const statuses = (responses) => responses.map((res) => res.status).sort();

// The round's clock and every player's marks, without the write counter.
const roundOf = async (lobby) => {
  const state = await stateOf(lobby);
  delete state.v;
  return state;
};

describe("a power-up is charged once", () => {
  it("charges two quick uses by one player once", async () => {
    const lobby = await createLobby({ members: 2 });
    const [player] = lobby.players;
    await lobby.start();
    await give(player, { doublePoints: 2 });

    const responses = await concurrently(2, () =>
      use(lobby, player, "Double Points")
    );

    expect(statuses(responses)).toEqual([200, 409]);
    expect((await stockOf(player)).doublePoints).toBe(1);
  });

  it("charges two teammates pressing the same team power-up together once", async () => {
    const lobby = await createLobby({ type: "coop-classic", members: 2 });
    const [first, second] = lobby.players;
    await lobby.start();
    await give(first, { doublePoints: 1 });
    await give(second, { doublePoints: 1 });

    const responses = await concurrently(2, (i) =>
      use(lobby, lobby.players[i], "Double Points")
    );

    expect(statuses(responses)).toEqual([200, 409]);
    const left = [await stockOf(first), await stockOf(second)].map(
      (stock) => stock.doublePoints
    );
    expect(left.sort()).toEqual([0, 1]);
    const { playerStates } = await stateOf(lobby);
    const marked = [first, second].filter(
      ({ username }) => playerStates[username].powerups["Double Points"]
    );
    expect(marked).toHaveLength(1);
  });

  it.each(["Hint Boost", "Add Time", "Double Points"])(
    "answers 409 to a second %s in the same question and charges the first only",
    async (name) => {
      const lobby = await createLobby({ members: 2 });
      const [player] = lobby.players;
      await lobby.start();
      await give(player, { hintBoosts: 2, addTimes: 2, doublePoints: 2 });

      const first = await use(lobby, player, name);
      const second = await use(lobby, player, name);

      expect([first.status, second.status]).toEqual([200, 409]);
      expect(second.body.message).toBe("Powerup already used this round.");
      const stock = Object.values(await stockOf(player));
      expect(stock.sort()).toEqual([1, 2, 2]);
    }
  );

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

describe("Add Time in a versus or solo match", () => {
  async function versusRound() {
    const { lobby, openedAt } = await fakedRound({ members: 2 });
    const [buyer, rival] = lobby.players;
    await give(buyer, { addTimes: 1 });
    return { lobby, openedAt, buyer, rival };
  }

  it("moves only the buyer's cutoff and the close, never the open time", async () => {
    const { lobby, openedAt, buyer, rival } = await versusRound();
    const option = await lobby.correctOption();
    const deadline = after(openedAt, LIMIT_SECONDS * 1000);

    setTime(openedAt, 29);
    expect((await use(lobby, buyer, "Add Time")).status).toBe(200);
    setTime(openedAt, 32);
    const late = await lobby.submit(rival, option);
    const extra = await lobby.submit(buyer, option);

    expect(late.status).toBe(409);
    expect(extra.status).toBe(200);
    expect(await stateOf(lobby)).toMatchObject({
      lastUpdate: openedAt,
      deadlineAt: deadline,
      closeAt: after(deadline, 500 + 5000)
    });
    setTime(openedAt, 36);
    const changed = await lobby.submit(buyer, option === 1 ? 2 : 1);
    expect(changed.status).toBe(409);
  });

  it("tells the players how much extra time each has", async () => {
    const { lobby, buyer, rival } = await versusRound();

    await use(lobby, buyer, "Add Time");

    const frames = socketFake.emitted.filter((e) => e.event === "updateState");
    const { playerStates } = frames.at(-1).payload.gameState;
    expect(playerStates[buyer.username].extraMs).toBe(5000);
    expect(playerStates[rival.username].extraMs ?? 0).toBe(0);
  });

  it("scores an answer in the extra time as one at the base limit", async () => {
    const { lobby, openedAt, buyer } = await versusRound();
    const option = await lobby.correctOption();

    setTime(openedAt, 29);
    await use(lobby, buyer, "Add Time");
    setTime(openedAt, 33);
    await lobby.submit(buyer, option);
    const { closeAt } = await stateOf(lobby);
    await tick(lobby.lobbyId, closeAt);

    // 100 * exp(-0.8 * (30 - 3) / (30 - 3)) = 44.9, so 45 for 30 s.
    const { playerStates, phase } = await stateOf(lobby);
    expect(phase).toBe("CLOSED");
    expect(playerStates[buyer.username].correctScore).toBe(45);
  });

  it("leaves another player's score as it was", async () => {
    const { lobby, openedAt, buyer, rival } = await versusRound();
    const option = await lobby.correctOption();

    setTime(openedAt, 6);
    await lobby.submit(rival, option);
    setTime(openedAt, 10);
    await use(lobby, buyer, "Add Time");
    const { closeAt } = await stateOf(lobby);
    await tick(lobby.lobbyId, closeAt);

    // 100 * exp(-0.8 * (6 - 3) / (30 - 3)) = 91.49, so 91.
    const { playerStates } = await stateOf(lobby);
    expect(playerStates[rival.username].correctScore).toBe(91);
  });

  it("neither applies nor charges once the player's own time is up", async () => {
    const { lobby, openedAt, buyer } = await versusRound();

    setTime(openedAt, LIMIT_SECONDS + 1);
    const res = await use(lobby, buyer, "Add Time");

    expect(res.status).toBe(409);
    expect((await stockOf(buyer)).addTimes).toBe(1);
    expect((await roundOf(lobby)).closeAt).toEqual(
      after(openedAt, LIMIT_SECONDS * 1000 + 500)
    );
  });
});

describe("Add Time in a co-op match", () => {
  it("gives the whole team the time, and the team one use", async () => {
    const { lobby, openedAt } = await fakedRound({ type: "coop-classic" });
    const [buyer, teammate] = lobby.players;
    await give(buyer, { addTimes: 1 });
    await give(teammate, { addTimes: 1 });
    const option = await lobby.correctOption();
    const deadline = after(openedAt, LIMIT_SECONDS * 1000);

    expect((await use(lobby, buyer, "Add Time")).status).toBe(200);
    const second = await use(lobby, teammate, "Add Time");
    setTime(openedAt, 33);
    const answer = await lobby.submit(teammate, option);

    expect(second.status).toBe(409);
    expect((await stockOf(teammate)).addTimes).toBe(1);
    expect(answer.status).toBe(200);
    expect(await stateOf(lobby)).toMatchObject({
      lastUpdate: openedAt,
      deadlineAt: after(deadline, 5000),
      closeAt: after(deadline, 500 + 5000)
    });
  });

  it("scores the team's answer in the extra time as one at the base limit", async () => {
    const { lobby, openedAt } = await fakedRound({ type: "coop-classic" });
    const [buyer, teammate] = lobby.players;
    await give(buyer, { addTimes: 1 });
    const option = await lobby.correctOption();

    setTime(openedAt, 29);
    await use(lobby, buyer, "Add Time");
    setTime(openedAt, 33);
    await lobby.submit(buyer, option);
    await lobby.submit(teammate, option);
    const { closeAt } = await stateOf(lobby);
    await tick(lobby.lobbyId, closeAt);

    const { team } = await stateOf(lobby);
    expect(team.teamCorrectScore).toBe(45);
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

  it("charges two quick uses once and keeps the hint", async () => {
    const { lobby, player } = await knowledgeRound();
    await give(player, { hintBoosts: 2 });

    const responses = await concurrently(2, () =>
      use(lobby, player, "Hint Boost")
    );

    expect(statuses(responses)).toEqual([200, 409]);
    expect((await stockOf(player)).hintBoosts).toBe(1);
    expect(await markOf(lobby, player)).toHaveLength(2);
  });

  it("answers 400 with no stock and leaves the hint unused", async () => {
    const { lobby, player } = await knowledgeRound();
    await give(player, {});

    const res = await use(lobby, player, "Hint Boost");

    expect(res.status).toBe(400);
    expect(await markOf(lobby, player)).toEqual([]);
  });
});
