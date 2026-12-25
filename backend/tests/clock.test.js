import { balanceOf } from "../game/wallet.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { settleMatch } from "../game/settlement.js";
import { stopClock, sweep } from "../game/clock.js";
import {
  LIMIT_SECONDS,
  after,
  fakedRound,
  settings,
  settle,
  stateOf,
  until
} from "./helpers/clockFixtures.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import {
  BASE_CURRENCY,
  givePlayersCurrency,
  playToTheLastAdvance
} from "./helpers/finishedMatch.js";
import { connectClient, startSocketServer } from "./helpers/socketClient.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the server clock", () => {
  it("closes a round at its close time and opens the next one 10 s later, with no client action", async () => {
    const { lobby, openedAt } = await fakedRound();
    const deadline = after(openedAt, LIMIT_SECONDS * 1000);
    expect(await stateOf(lobby)).toMatchObject({
      deadlineAt: deadline,
      closeAt: after(deadline, 500)
    });

    await vi.advanceTimersByTimeAsync(LIMIT_SECONDS * 1000 + 499);
    await settle();
    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 1 });

    await vi.advanceTimersByTimeAsync(1);
    await until(async () => (await stateOf(lobby)).phase === "CLOSED");
    const closed = await stateOf(lobby);
    expect(closed.intermissionEnd).toEqual(after(openedAt, 40_500));
    expect(
      closed.playerStates[lobby.players[0].username].answerHistory
    ).toEqual({ 1: "missing" });
    const lastFrame = () =>
      socketFake.emitted.findLast(({ event }) => event === "updateState");
    await until(() => lastFrame().payload.gameState.v === closed.v);
    const frame = lastFrame();
    expect(frame.payload.serverNow).toBeInstanceOf(Date);
    expect(frame.payload.gameState).toMatchObject({
      v: closed.v,
      intermissionEnd: closed.intermissionEnd
    });

    await vi.advanceTimersByTimeAsync(10_000);
    await until(async () => (await stateOf(lobby)).round === 2);
    expect(await stateOf(lobby)).toMatchObject({
      phase: "OPEN",
      lastUpdate: after(openedAt, 40_500),
      closeAt: after(openedAt, 40_500 + LIMIT_SECONDS * 1000 + 500)
    });
  });

  it("takes an answer 400 ms after the deadline and refuses one 600 ms after, and the late one closes the round", async () => {
    const { lobby, openedAt } = await fakedRound();
    const [a, b] = lobby.players;
    const deadline = after(openedAt, LIMIT_SECONDS * 1000);
    const correct = await lobby.correctOption();

    vi.setSystemTime(after(deadline, 400));
    const inside = await lobby.submit(a, correct);
    vi.setSystemTime(after(deadline, 600));
    const late = await lobby.submit(b, correct);

    expect([inside.status, late.status]).toEqual([200, 409]);
    const state = await stateOf(lobby);
    expect(Object.keys(state.answers)).toEqual([a.username]);
    expect(state.phase).toBe("CLOSED");
  });

  it("closes a round that fell due while the server was down within one sweep", async () => {
    const lobby = await createLobby({ members: 2, settings });
    await lobby.start();
    stopClock();
    await lobby.openedSecondsAgo(LIMIT_SECONDS + 1);

    await sweep();

    const state = await stateOf(lobby);
    expect(state.phase).toBe("CLOSED");
    expect(state.playerStates[lobby.players[1].username].answerHistory).toEqual(
      { 1: "missing" }
    );
  });

  it("opens the next round when a sweep finds the intermission over", async () => {
    const lobby = await createLobby({ members: 2, settings });
    await lobby.start();
    await lobby.openedSecondsAgo(LIMIT_SECONDS + 1);
    await sweep();
    expect((await stateOf(lobby)).phase).toBe("CLOSED");
    stopClock();
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.intermissionEnd": new Date(Date.now() - 1000) } }
    );

    await sweep();

    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 2 });
  });

  it("starts the next round at once when everyone is ready, before the intermission ends", async () => {
    const lobby = await createLobby({ members: 2, settings });
    await lobby.start();
    await lobby.openedSecondsAgo(LIMIT_SECONDS + 1);
    await sweep();

    await lobby.advance(lobby.players[0]);
    expect((await stateOf(lobby)).phase).toBe("CLOSED");
    await lobby.advance(lobby.players[1]);

    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 2 });
  });

  it("moves the close of a round 5 s later for Add Time, and the timer follows", async () => {
    const { lobby, openedAt } = await fakedRound({ members: 2 });
    const [player] = lobby.players;
    await Profile.updateOne(
      { username: player.username },
      { $set: { "powerups.addTimes": 1 } }
    );

    const res = await request
      .post(`/api/lobby/use-powerup/${lobby.lobbyId}`)
      .set("Cookie", player.cookie)
      .send({ powerupName: "Add Time" });

    expect(res.status).toBe(200);
    expect((await stateOf(lobby)).closeAt).toEqual(
      after(openedAt, LIMIT_SECONDS * 1000 + 500 + 5000)
    );
    await vi.advanceTimersByTimeAsync(LIMIT_SECONDS * 1000 + 1000);
    await settle();
    expect((await stateOf(lobby)).phase).toBe("OPEN");
    await vi.advanceTimersByTimeAsync(4500);
    await until(async () => (await stateOf(lobby)).phase === "CLOSED");
  });
});

describe("the end of a match", () => {
  async function lastRoundClosed() {
    const lobby = await createLobby({
      type: "solo-classic",
      members: 1,
      settings
    });
    const [player] = lobby.players;
    await givePlayersCurrency(lobby);
    await playToTheLastAdvance(lobby, [player], { [player.username]: 300 });
    expect(await stateOf(lobby)).toMatchObject({ phase: "CLOSED", round: 3 });
    return lobby;
  }

  const currencyOf = async (player) =>
    balanceOf(await Profile.findOne({ username: player.username }).lean());

  it("pays once and returns the lobby to waiting, and a replayed advance changes nothing", async () => {
    const lobby = await lastRoundClosed();
    const [player] = lobby.players;

    await lobby.advance(player);
    const paid = await currencyOf(player);
    const settled = await lobby.document();
    const replay = await request
      .post(`/api/lobby/intermission-ready/${lobby.lobbyId}`)
      .set("Cookie", player.cookie)
      .send({ round: 3 });

    expect(paid).toBeGreaterThan(BASE_CURRENCY);
    expect(settled.status).toBe("waiting");
    expect(replay.status).toBe(200);
    expect(await currencyOf(player)).toBe(paid);
    expect(await lobby.document()).toEqual(settled);
  });

  it("pays exactly once when the server restarts after the last round closed and some of the payout was made", async () => {
    const lobby = await lastRoundClosed();
    const [player] = lobby.players;
    // The process died after paying the match and before returning the lobby to waiting.
    await settleMatch(await lobby.document(), new Date());
    const paidBeforeCrash = await currencyOf(player);
    stopClock();
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.intermissionEnd": new Date(Date.now() - 1000) } }
    );

    await Promise.all([sweep(), sweep()]);

    expect(paidBeforeCrash).toBeGreaterThan(BASE_CURRENCY);
    expect(await currencyOf(player)).toBe(paidBeforeCrash);
    expect((await lobby.document()).status).toBe("waiting");
    const profile = await Profile.findOne({ username: player.username });
    expect(profile.matchHistory).toHaveLength(1);
  });
});

describe("the time acknowledgement", () => {
  it("answers a client with the server's time", async () => {
    const server = await startSocketServer();
    const client = await connectClient(server.url, fixtures.basic.cookie);
    try {
      const before = Date.now();

      const { serverNow } = await client.emitWithAck("time");

      expect(Date.parse(serverNow)).toBeGreaterThanOrEqual(before - 1000);
      expect(Date.parse(serverNow)).toBeLessThanOrEqual(Date.now() + 1000);
    } finally {
      client.close();
      await server.close();
    }
  });
});
