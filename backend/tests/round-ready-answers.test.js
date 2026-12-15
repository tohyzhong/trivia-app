import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

afterEach(() => vi.restoreAllMocks());

const stateOf = async (lobby) => (await lobby.document()).gameState;
const closedRound = async (options) => {
  const lobby = await createLobby(options);
  await lobby.start();
  for (const player of lobby.players) await lobby.answerAndLock(player);
  return lobby;
};
const readyAs = (lobbyId, cookie, body = {}) =>
  request
    .post(`/api/lobby/intermission-ready/${lobbyId}`)
    .set("Cookie", cookie)
    .send(body);
const updateFrames = () =>
  socketFake.emitted.filter(({ event }) => event === "updateState");

describe("marking ready for the next round", () => {
  it("answers that the player is marked, and shows every player the mark when the round does not open yet", async () => {
    const lobby = await closedRound({ members: 2 });
    const [a, b] = lobby.players;
    socketFake.reset();

    const res = await lobby.advance(a);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: "Marked as ready." });
    const frames = updateFrames();
    expect(frames).toHaveLength(1);
    expect(frames[0].room).toBe(lobby.lobbyId);
    const { playerStates } = frames[0].payload.gameState;
    expect(playerStates[a.username].ready).toBe(true);
    expect(playerStates[b.username].ready).not.toBe(true);
  });

  it("marks the caller in the lobby named in the request, not in another lobby", async () => {
    const first = await closedRound({ members: 2 });
    const second = await closedRound({ members: 2 });
    const [a] = second.players;

    const res = await second.advance(a);

    expect(res.status).toBe(200);
    expect((await stateOf(second)).playerStates[a.username].ready).toBe(true);
    for (const player of first.players) {
      expect(
        (await stateOf(first)).playerStates[player.username].ready
      ).not.toBe(true);
    }
  });

  it("answers 404 for a lobby that does not exist", async () => {
    const res = await readyAs("no-such-lobby", fixtures.basic.cookie);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Lobby not found" });
  });
});

describe("a ready request that cannot mark", () => {
  it("tells someone outside the lobby that the player is not in the game", async () => {
    const lobby = await closedRound({ members: 2 });

    const res = await readyAs(lobby.lobbyId, fixtures.basic.cookie);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: "Player not found in game state" });
  });

  it("tells a player of a lobby that is not in a match that it is not in a match", async () => {
    const lobby = await createLobby({ members: 2 });

    const res = await lobby.advance(lobby.players[0]);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "The lobby is not in a match." });
  });

  it("tells a player that an open round does not allow an advance", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();

    const res = await lobby.advance(lobby.players[0]);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      message: "Not allowed to advance lobby while question is ongoing"
    });
  });
});

describe("a ready request when the database fails", () => {
  it("answers 500 and marks nobody", async () => {
    const lobby = await closedRound({ members: 2 });
    const [a] = lobby.players;
    const failure = new Error("database down");
    vi.spyOn(Lobby, "findOneAndUpdate").mockImplementation(() => ({
      lean: () => Promise.reject(failure)
    }));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await lobby.advance(a);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: "Error starting lobby." });
    vi.restoreAllMocks();
    expect((await stateOf(lobby)).playerStates[a.username].ready).not.toBe(
      true
    );
  });
});
