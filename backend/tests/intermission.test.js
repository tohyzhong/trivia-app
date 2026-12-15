import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { tick } from "../game/clock.js";
import { concurrently } from "./helpers/concurrently.js";
import { socketFake } from "./helpers/fakes.js";
import { interleave } from "./helpers/interleave.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

afterEach(() => vi.restoreAllMocks());

const stateOf = async (lobby) => (await lobby.document()).gameState;

describe("a request that loses an early move", () => {
  const lastFrame = () =>
    socketFake.emitted.filter(({ event }) => event === "updateState").at(-1)
      .payload.gameState;

  it("emits no stale frame when two players are ready together", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [a, b] = lobby.players;
    await lobby.lockAll();
    await lobby.submit(a, 1);
    await lobby.submit(b, 1);
    await lobby.lockAll();
    await lobby.advance(a);
    // b's move to the next round loses to a's request landing right before it.
    interleave("findOneAndUpdate", {
      matches: (_filter, update) => update.$set?.["gameState.phase"] === "OPEN",
      during: () => lobby.advance(a)
    });
    socketFake.reset();

    const loser = await lobby.advance(b);

    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 2 });
    expect(lastFrame()).toMatchObject({
      currentQuestion: 2,
      answerRevealed: false
    });
    expect(loser.status).toBe(200);
  });

  it("tells a Ready that lost the round to the next round's opening that the round already advanced", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [a, b] = lobby.players;
    await lobby.submit(a, 1);
    await lobby.submit(b, 1);
    await lobby.lockAll();
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.intermissionEnd": new Date(Date.now() - 1000) } }
    );
    // b's mark loses to a's Ready, which opens round 2 because the intermission is over.
    interleave("findOneAndUpdate", {
      matches: (_filter, update) =>
        update.$set?.[`gameState.playerStates.${b.username}.ready`] === true,
      during: () => lobby.advance(a)
    });

    const loser = await lobby.advance(b);

    expect(loser.status).toBe(200);
    expect(loser.body.message).toBe("Round already advanced.");
    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 2 });
  });

  it("emits no stale frame when the last lock loses to the timer close", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [a, b] = lobby.players;
    await lobby.submit(a, 1);
    await lobby.submit(b, 1);
    await lobby.lock(a);
    await lobby.openedSecondsAgo(20);
    const { closeAt } = await stateOf(lobby);
    interleave("findOneAndUpdate", {
      matches: (_filter, update) =>
        update.$set?.["gameState.phase"] === "CLOSED",
      during: () => tick(lobby.lobbyId, closeAt)
    });
    socketFake.reset();

    const res = await lobby.lock(b);

    expect(res.status).toBe(200);
    expect((await stateOf(lobby)).phase).toBe("CLOSED");
    expect(lastFrame().answerRevealed).toBe(true);
  });
});

describe("a leave that cannot move the round on", () => {
  it("still answers 200, and logs the failure", async () => {
    const lobby = await createLobby({ members: 3 });
    await lobby.start();
    const [a, b, c] = lobby.players;
    await lobby.answerAndLock(a);
    await lobby.answerAndLock(b);
    const real = Lobby.findOneAndUpdate.bind(Lobby);
    vi.spyOn(Lobby, "findOneAndUpdate").mockImplementation((...args) =>
      args[1].$set?.["gameState.phase"] === "CLOSED"
        ? { lean: () => Promise.reject(new Error("database down")) }
        : real(...args)
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await lobby.leave(c);

    expect(res.status).toBe(200);
    expect(logged).toHaveBeenCalled();
    expect(
      await Lobby.collection.findOne({ lobbyId: lobby.lobbyId })
    ).toMatchObject({
      players: expect.not.objectContaining({ [c.username]: expect.anything() })
    });
  });
});

describe("the intermission", () => {
  const closedRound = async (options) => {
    const lobby = await createLobby(options);
    await lobby.start();
    for (const player of lobby.players) await lobby.answerAndLock(player);
    return lobby;
  };

  it("opens the next round at once when everyone is ready", async () => {
    const lobby = await closedRound({ members: 2 });
    const [a, b] = lobby.players;

    expect((await lobby.advance(a)).status).toBe(200);
    expect(await stateOf(lobby)).toMatchObject({ phase: "CLOSED", round: 1 });
    expect((await lobby.advance(b)).status).toBe(200);

    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 2 });
  });

  it("counts only players still in the lobby", async () => {
    const lobby = await closedRound({ members: 3 });
    const [a, b, c] = lobby.players;
    await lobby.advance(a);
    await lobby.advance(b);
    expect((await stateOf(lobby)).round).toBe(1);

    await lobby.leave(c);

    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 2 });
  });

  it("opens the round after two players are ready together, once", async () => {
    const lobby = await closedRound({ members: 2 });
    socketFake.reset();

    const results = await concurrently(2, (i) =>
      lobby.advance(lobby.players[i])
    );

    expect(results.map((res) => res.status)).toEqual([200, 200]);
    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 2 });
  });

  it("takes the match to the end after the last round", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    const [player] = lobby.players;
    await lobby.start();
    for (let round = 1; round <= 3; round++) {
      await lobby.answerAndLock(player);
      await lobby.advance(player);
    }

    expect((await stateOf(lobby)).phase).toBe("LOBBY");
  });

  it("answers 409 while a round is open", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();

    expect((await lobby.advance(lobby.players[0])).status).toBe(409);
  });

  it("answers 400 for someone outside the lobby", async () => {
    const lobby = await closedRound({ members: 2 });

    const res = await request
      .post(`/api/lobby/intermission-ready/${lobby.lobbyId}`)
      .set("Cookie", fixtures.basic.cookie)
      .send({});

    expect(res.status).toBe(400);
  });
});
