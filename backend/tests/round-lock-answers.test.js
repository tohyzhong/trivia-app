import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { socketFake } from "./helpers/fakes.js";
import { interleave } from "./helpers/interleave.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const stateOf = async (lobby) => (await lobby.document()).gameState;
const lockRequest = (lobby, player, body) =>
  request
    .post(`/api/lobby/lock/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send(body);

describe("the answer to a lock request that cannot be taken", () => {
  it("tells a player with no answer to answer first", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();

    const res = await lobby.lock(lobby.players[0]);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Answer first." });
  });

  it("tells a player that the answer was there only after the lock was refused that it could not be locked in", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;
    // The answer lands after the lock found none and before the refusal looks at the lobby.
    interleave("findOne", {
      matches: (filter) => `players.${player.username}` in filter,
      during: () => lobby.submit(player, 1)
    });

    const res = await lobby.lock(player);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Could not lock in." });
  });

  it("tells a player outside the lobby that the lobby or player was not found", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();

    const res = await lockRequest(lobby, fixtures.basic, {
      round: 1,
      locked: true
    });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Lobby or player not found." });
  });

  it("tells a player that a lobby that has not started has not started", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });

    const res = await lobby.lock(lobby.players[0], { round: 1 });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "The game has not started." });
  });

  it("tells a player who names another round than the open one that the round is over", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;
    await lobby.submit(player, 1);

    const res = await lobby.lock(player, { round: 2 });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "That round is over." });
  });

  it("tells a player that a round that has closed is over, whichever round is named", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;
    await lobby.answerAndLock(player);
    expect((await stateOf(lobby)).phase).toBe("CLOSED");

    const current = await lobby.lock(player, { locked: false });
    const stale = await lobby.lock(player, { round: 99 });

    for (const res of [current, stale]) {
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ message: "That round is over." });
    }
  });

  it("tells a late player that time is up, and closes a round whose timer was lost", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;
    await lobby.submit(player, 1);
    await lobby.openedSecondsAgo(61);

    const res = await lobby.lock(player);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Time is up." });
    expect(await stateOf(lobby)).toMatchObject({
      phase: "CLOSED",
      answerRevealed: true
    });
  });

  it("tells a player who locks at the very moment the round closes that time is up", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;
    await lobby.submit(player, 1);
    const { closeAt } = await stateOf(lobby);
    // Only Date: timers and promises must keep running for the request and the database.
    vi.useFakeTimers({ toFake: ["Date"], now: closeAt });

    const res = await lobby.lock(player);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Time is up." });
  });
});

describe("a lock request that is taken", () => {
  it("answers that the answer is locked in, and sends the caller's own selection to the caller's room only", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [a] = lobby.players;
    await lobby.submit(a, 3);
    socketFake.reset();

    const res = await lobby.lock(a);

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Answer locked in.");
    const sent = socketFake.emitted.filter(
      ({ event }) => event === "ownSelection"
    );
    expect(sent).toHaveLength(1);
    expect(sent[0].room).toBe(`user:${a.username}`);
    expect(sent[0].payload).toMatchObject({ option: 3, locked: true });
  });

  it("answers that the answer is unlocked, with the selection unlocked", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [a] = lobby.players;
    await lobby.submit(a, 2);
    await lobby.lock(a);

    const res = await lobby.lock(a, { locked: false });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Answer unlocked.");
    expect(res.body.ownSelection).toMatchObject({ option: 2, locked: false });
  });

  it("answers that the answer is revealed only when that lock closes the round", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [a, b] = lobby.players;
    await lobby.submit(a, 1);
    await lobby.submit(b, 1);

    const first = await lobby.lock(a);
    const last = await lobby.lock(b);

    expect(first.body.message).toBe("Answer locked in.");
    expect(last.body.message).toBe("All players locked in. Answer revealed.");
  });
});

describe("a lock request when the database fails", () => {
  it("answers 500 and keeps the round open", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;
    await lobby.submit(player, 1);
    const failure = new Error("database down");
    vi.spyOn(Lobby, "findOneAndUpdate").mockImplementation(() => ({
      lean: () => Promise.reject(failure)
    }));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await lobby.lock(player);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: "Error locking in." });
    vi.restoreAllMocks();
    expect((await stateOf(lobby)).phase).toBe("OPEN");
  });
});
