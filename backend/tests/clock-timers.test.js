import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import {
  MAX_ATTEMPTS,
  arm,
  isDue,
  runDue,
  startClock,
  stopClock,
  sweep,
  tick
} from "../game/clock.js";
import {
  LIMIT_SECONDS,
  after,
  fakedRound,
  settings,
  settle,
  stateOf,
  until
} from "./helpers/clockFixtures.js";
import { createLobby } from "./helpers/lobbyBuilder.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const openLobby = (lobbyId, closeAt) => ({
  lobbyId,
  gameState: { phase: "OPEN", closeAt }
});
const FAR = () => new Date(Date.now() + 3_600_000);

describe("whether a lobby is due", () => {
  const now = new Date("2030-01-01T12:00:00Z");
  const at = (ms) => new Date(now.getTime() + ms);

  it("is due when an open round is past its close time, or a revealed one past its intermission", () => {
    expect(isDue({ gameState: { phase: "OPEN", closeAt: at(-1) } }, now)).toBe(
      true
    );
    expect(isDue({ gameState: { phase: "OPEN", closeAt: at(1) } }, now)).toBe(
      false
    );
    expect(
      isDue({ gameState: { phase: "CLOSED", intermissionEnd: at(-1) } }, now)
    ).toBe(true);
    expect(
      isDue({ gameState: { phase: "CLOSED", intermissionEnd: at(1) } }, now)
    ).toBe(false);
  });

  it("is never due in a waiting lobby", () => {
    expect(isDue({ gameState: { phase: "LOBBY" } }, now)).toBe(false);
  });
});

describe("the timer of a lobby", () => {
  it("is one timer per lobby, and arming again moves it", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const base = vi.getTimerCount();

    arm(openLobby("one", FAR()));
    arm(openLobby("one", FAR()));
    expect(vi.getTimerCount() - base).toBe(1);

    arm(openLobby("two", FAR()));
    expect(vi.getTimerCount() - base).toBe(2);
  });

  it("is dropped when the lobby has nothing due", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const base = vi.getTimerCount();

    arm(openLobby("one", FAR()));
    arm({ lobbyId: "one", gameState: { phase: "LOBBY" } });
    arm({ lobbyId: "two", gameState: { phase: "LOBBY" } });

    expect(vi.getTimerCount() - base).toBe(0);
  });

  it("does not keep the process alive", () => {
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");

    arm(openLobby("one", FAR()));

    expect(setTimeoutSpy.mock.results[0].value.hasRef()).toBe(false);
  });

  it("logs a failed tick and goes on", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const error = new Error("db down");
    vi.spyOn(Lobby.collection, "findOne").mockRejectedValue(error);
    vi.spyOn(console, "error").mockImplementation(() => {});
    arm(openLobby("one", new Date(Date.now() + 1000)));

    await vi.advanceTimersByTimeAsync(1000);

    expect(console.error).toHaveBeenCalledWith("Round timer failed", error);
  });

  it("closes a round when it fires, and is set again for the lobby after it", async () => {
    const { lobby } = await fakedRound();
    const { closeAt } = await stateOf(lobby);

    await vi.advanceTimersByTimeAsync(closeAt - Date.now());
    await until(async () => (await stateOf(lobby)).phase === "CLOSED");
    await settle();
    await vi.advanceTimersByTimeAsync(10_000);
    await until(async () => (await stateOf(lobby)).round === 2);
    await settle();
    const second = await stateOf(lobby);
    await vi.advanceTimersByTimeAsync(second.closeAt - Date.now());

    await until(async () => (await stateOf(lobby)).phase === "CLOSED");
    expect((await stateOf(lobby)).round).toBe(2);
  });
});

describe("the timer after the last round", () => {
  it("is dropped when the last advance returns the lobby to waiting", async () => {
    const { lobby } = await fakedRound({ type: "solo-classic", members: 1 });
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameSettings.numQuestions": 1 } }
    );
    const [player] = lobby.players;
    await lobby.answerAndLock(player);
    expect((await stateOf(lobby)).phase).toBe("CLOSED");
    await settle();
    const withIntermissionTimer = vi.getTimerCount();

    await lobby.advance(player);

    expect((await lobby.document()).status).toBe("waiting");
    expect(vi.getTimerCount()).toBe(withIntermissionTimer - 1);
  });
});

describe("running what is due", () => {
  it("sets the timer again for a lobby that is not due, so a moved deadline is followed", async () => {
    const { lobby } = await fakedRound();
    const { closeAt } = await stateOf(lobby);
    stopClock();

    await tick(lobby.lobbyId);
    await vi.advanceTimersByTimeAsync(closeAt - Date.now());

    await until(async () => (await stateOf(lobby)).phase === "CLOSED");
  });

  // A lobby whose round is due, with the writes of the move losing.
  async function dueRound() {
    await createLobby({ members: 1 });
    const { lobby, openedAt } = await fakedRound();
    stopClock();
    vi.setSystemTime(after(openedAt, (LIMIT_SECONDS + 1) * 1000));
    return lobby;
  }
  const loseWrites = (losses) => {
    const real = Lobby.findOneAndUpdate.bind(Lobby);
    let calls = 0;
    return vi
      .spyOn(Lobby, "findOneAndUpdate")
      .mockImplementation((...args) =>
        ++calls > losses ? real(...args) : { lean: async () => null }
      );
  };

  it("reads a lost lobby again and tries up to the attempt limit, then leaves the rest to its timer", async () => {
    const lobby = await dueRound();
    const spy = loseWrites(Infinity);

    const left = await runDue(await lobby.document());

    expect(left.lobbyId).toBe(lobby.lobbyId);
    expect(left.gameState.phase).toBe("OPEN");
    expect(spy).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    vi.restoreAllMocks();
    await vi.advanceTimersByTimeAsync(1);
    await until(async () => (await stateOf(lobby)).phase === "CLOSED");
  });

  it("returns the lobby a late attempt moved", async () => {
    const lobby = await dueRound();
    loseWrites(MAX_ATTEMPTS - 1);

    const moved = await runDue(await lobby.document());

    expect(moved.gameState.phase).toBe("CLOSED");
  });
});

describe("the clock of the process", () => {
  const faked = [
    "setTimeout",
    "clearTimeout",
    "setInterval",
    "clearInterval",
    "Date"
  ];

  // Marks the open round of `lobby` as due without moving any timer.
  const makeDue = (lobby) =>
    Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.closeAt": new Date(Date.now() - 1) } }
    );

  async function startedRound() {
    const lobby = await createLobby({ members: 2, settings });
    vi.useFakeTimers({ toFake: faked });
    vi.setSystemTime(new Date());
    await lobby.start();
    return lobby;
  }

  it("sweeps the due lobbies on an interval", async () => {
    const lobby = await startedRound();
    await startClock();
    await makeDue(lobby);

    await vi.advanceTimersByTimeAsync(15_000);

    await until(async () => (await stateOf(lobby)).phase === "CLOSED");
  });

  it("sweeps nothing and fires no timer once stopped", async () => {
    const lobby = await startedRound();
    await startClock();
    stopClock();
    expect(vi.getTimerCount()).toBe(0);
    await makeDue(lobby);

    await vi.advanceTimersByTimeAsync((LIMIT_SECONDS + 60) * 1000);

    await settle();
    expect((await stateOf(lobby)).phase).toBe("OPEN");
  });

  it("does not keep the process alive", async () => {
    const intervalSpy = vi.spyOn(globalThis, "setInterval");

    await startClock();

    expect(intervalSpy.mock.results[0].value.hasRef()).toBe(false);
  });

  it("logs a failed first pass and a failed sweep, and keeps running", async () => {
    const error = new Error("db down");
    vi.spyOn(Lobby.collection, "find").mockImplementation(() => {
      throw error;
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: faked });

    await startClock();
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenLastCalledWith("Round sweep failed", error);

    await vi.advanceTimersByTimeAsync(15_000);
    expect(console.error).toHaveBeenCalledTimes(2);
    expect(console.error).toHaveBeenLastCalledWith("Round sweep failed", error);
  });

  it("logs a lobby whose round cannot be moved and still moves the others", async () => {
    // A co-op round whose question is gone cannot be scored, so closing it throws.
    const broken = await createLobby({
      type: "coop-classic",
      members: 2,
      settings
    });
    const healthy = await createLobby({ members: 2, settings });
    await broken.start();
    await healthy.start();
    await broken.openedSecondsAgo(LIMIT_SECONDS + 1);
    await healthy.openedSecondsAgo(LIMIT_SECONDS + 1);
    await Lobby.collection.updateOne(
      { lobbyId: broken.lobbyId },
      { $set: { "gameState.question": null } }
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    await sweep();

    expect(console.error).toHaveBeenCalledWith(
      `Round sweep failed for lobby ${broken.lobbyId}`,
      expect.any(TypeError)
    );
    expect((await stateOf(healthy)).phase).toBe("CLOSED");
  });
});
