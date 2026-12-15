import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { dueFilter, startClock, sweep, tick } from "../game/clock.js";
import {
  LIMIT_SECONDS,
  after,
  settings,
  stateOf,
  until
} from "./helpers/clockFixtures.js";
import { interleave } from "./helpers/interleave.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("advance by someone outside the lobby", () => {
  it("answers no game state, whatever round the caller names", async () => {
    // A waiting lobby and a stale round number take the early "already advanced" answer.
    const lobby = await createLobby({ members: 2, settings });

    const res = await request
      .post(`/api/lobby/intermission-ready/${lobby.lobbyId}`)
      .set("Cookie", fixtures.basic.cookie)
      .send({ round: 1 });

    expect(res.status).toBe(400);
    expect(res.body.gameState).toBeUndefined();
  });
});

describe("the sweep", () => {
  it("asks only for lobbies that are due, through the two due indexes", async () => {
    const plan = await Lobby.collection
      .find(dueFilter(new Date()), { projection: { lobbyId: 1 } })
      .explain();

    const text = JSON.stringify(plan);
    expect(text).toContain("gameState.phase_1_gameState.closeAt_1");
    expect(text).toContain("gameState.phase_1_gameState.intermissionEnd_1");
    expect(text).not.toContain("COLLSCAN");
  });

  it("leaves a lobby that is not due alone", async () => {
    const lobby = await createLobby({ members: 2, settings });
    await lobby.start();
    const before = await lobby.document();

    await sweep();

    expect(await lobby.document()).toEqual(before);
  });

  it("keeps the timer of a round that closed early while the boot pass was running", async () => {
    const due = await createLobby({ members: 2, settings });
    const early = await createLobby({
      type: "solo-classic",
      members: 1,
      settings
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date());
    await due.start();
    await early.start();
    await due.openedSecondsAgo(LIMIT_SECONDS + 1);
    // The solo round closes when its player locks in while the pass is busy with the due lobby.
    interleave("findOneAndUpdate", {
      matches: (filter) => filter.lobbyId === due.lobbyId,
      after: true,
      during: () => early.answerAndLock(early.players[0])
    });

    await startClock();

    expect((await stateOf(early)).phase).toBe("CLOSED");
    await vi.advanceTimersByTimeAsync(10_000);
    await until(async () => (await stateOf(early)).round === 2);
  });
});

describe("a close that races Add Time", () => {
  it("loses to it and leaves the round open until the moved close time", async () => {
    const lobby = await createLobby({ members: 2, settings });
    await lobby.start();
    const { closeAt } = await stateOf(lobby);
    const moved = after(closeAt, 5000);
    interleave("findOne", {
      matches: () => true,
      after: true,
      during: () =>
        Lobby.collection.updateOne(
          { lobbyId: lobby.lobbyId },
          { $set: { "gameState.closeAt": moved } }
        )
    });

    await tick(lobby.lobbyId, closeAt);

    expect(await stateOf(lobby)).toMatchObject({
      phase: "OPEN",
      closeAt: moved
    });
  });
});

describe("a clock that cannot close a round", () => {
  // A co-op round whose question is gone cannot be scored, so closing it throws.
  async function unscorableDueRound() {
    const lobby = await createLobby({
      type: "coop-classic",
      members: 2,
      settings
    });
    await lobby.start();
    await lobby.openedSecondsAgo(LIMIT_SECONDS + 1);
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.question": null } }
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    return lobby;
  }

  it("still lets a player connect", async () => {
    const lobby = await unscorableDueRound();

    const res = await request
      .post(`/api/lobby/connect/${lobby.lobbyId}`)
      .set("Cookie", lobby.players[0].cookie);

    expect(res.status).toBe(200);
    expect(console.error).toHaveBeenCalledWith(
      "Round tick failed",
      expect.any(TypeError)
    );
  });

  it("still answers a late answer with 409", async () => {
    const lobby = await unscorableDueRound();

    const res = await lobby.submit(lobby.players[0], 1);

    expect(res.status).toBe(409);
  });
});
