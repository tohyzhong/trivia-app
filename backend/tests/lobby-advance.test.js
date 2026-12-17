import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { concurrently } from "./helpers/concurrently.js";
import { socketFake } from "./helpers/fakes.js";
import { playToTheLastAdvance } from "./helpers/finishedMatch.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";

afterEach(() => vi.restoreAllMocks());

const act = (method, lobby, action, player, body = {}) =>
  request[method](`/api/lobby/${action}/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send(body);

const stateOf = async (lobby) => (await lobby.document()).gameState;

const advanceFrom = (lobby, player, round) =>
  act("post", lobby, "intermission-ready", player, { round });
const roundTwoFrames = () =>
  socketFake.emitted.filter(
    (entry) =>
      entry.event === "updateState" &&
      entry.payload.gameState.currentQuestion === 2
  );

async function revealedRoundOne() {
  const lobby = await createLobby({ members: 2 });
  await lobby.start();
  for (const player of lobby.players) {
    await lobby.submit(player, await lobby.correctOption());
  }
  await lobby.lockAll();
  socketFake.reset();
  return lobby;
}

describe("a Ready that fails", () => {
  it("says that the player was not marked ready", async () => {
    const lobby = await revealedRoundOne();
    vi.spyOn(Lobby.collection, "findOne").mockRejectedValueOnce(
      new Error("database down")
    );

    const res = await lobby.advance(lobby.host);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: "Error marking ready." });
  });
});

describe("advancing together", () => {
  it("opens the next round once when every player advances at the same moment", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    for (const player of lobby.players) {
      await lobby.submit(player, await lobby.correctOption());
    }
    await lobby.lockAll();

    // Both name the round, as the web client does: one that arrives after the next round opened
    // is then answered as done instead of being refused for the open question.
    const responses = await concurrently(2, (i) =>
      lobby.advance(lobby.players[i], { round: 1 })
    );

    expect(responses.map((res) => res.status)).toEqual([200, 200]);
    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 2 });
  });
});

describe("advancing from a round the client names", () => {
  it("answers 200 to both of two parallel advances and opens round 2 once", async () => {
    const lobby = await revealedRoundOne();

    const responses = await concurrently(2, (i) =>
      advanceFrom(lobby, lobby.players[i], 1)
    );

    expect(responses.map((res) => res.status)).toEqual([200, 200]);
    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 2 });
    expect(roundTwoFrames()).toHaveLength(1);
  });

  it("answers 200 and changes nothing to an advance from a round that is over", async () => {
    const lobby = await revealedRoundOne();
    for (const player of lobby.players) {
      await advanceFrom(lobby, player, 1);
    }
    const before = await stateOf(lobby);
    socketFake.reset();

    const late = await advanceFrom(lobby, lobby.players[0], 1);

    expect(late.status).toBe(200);
    expect(await stateOf(lobby)).toEqual(before);
    expect(socketFake.emitted).toEqual([]);
  });

  it("answers 200 and changes nothing to an advance from the last round of a match that has reset", async () => {
    const lobby = await createLobby({ members: 2 });
    await playToTheLastAdvance(lobby, lobby.players, {});
    for (const player of lobby.players) {
      await advanceFrom(lobby, player, 3);
    }
    const before = await lobby.document();
    socketFake.reset();

    const late = await advanceFrom(lobby, lobby.players[0], 3);

    expect(late.status).toBe(200);
    expect(await lobby.document()).toEqual(before);
    expect(socketFake.emitted).toEqual([]);
  });

  it("still refuses an advance that names no round while the round is open", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();

    const res = await lobby.advance(lobby.players[0]);

    expect(res.status).toBe(409);
  });

  it.each([0, -1, 1.5, "1"])("rejects the round %j with 400", async (round) => {
    const lobby = await revealedRoundOne();

    const res = await advanceFrom(lobby, lobby.players[0], round);

    expect(res.status).toBe(400);
  });
});
