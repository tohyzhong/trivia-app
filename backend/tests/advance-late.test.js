import { describe, expect, it } from "vitest";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";
import { ROUNDS, playToTheLastAdvance } from "./helpers/finishedMatch.js";

async function everyoneAnswers(lobby) {
  for (const player of lobby.players) {
    await lobby.submit(player, await lobby.correctOption());
  }
}

describe("an advance request that names a round the lobby already left", () => {
  it("is answered as done and changes nothing", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players;
    await lobby.start();
    await everyoneAnswers(lobby);
    expect((await lobby.advance(host, { round: 1 })).status).toBe(200);
    expect((await lobby.advance(guest, { round: 1 })).status).toBe(200);
    expect((await lobby.document()).gameState.currentQuestion).toBe(2);

    const late = await lobby.advance(host, { round: 1 });

    expect(late.status).toBe(200);
    expect(late.body).toMatchObject({
      message: "The round already advanced.",
      status: "in-progress",
      currentQuestion: 2
    });
    const stored = await lobby.document();
    expect(stored.gameState.currentQuestion).toBe(2);
    expect(stored.gameState.playerStates[host.username].ready).toBe(false);
    expect(stored.gameState.countdownStarted).toBe(false);
  });

  it("is answered as done after the match has ended", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players;
    await playToTheLastAdvance(lobby, lobby.players, {});
    expect((await lobby.advance(host, { round: ROUNDS })).status).toBe(200);
    expect((await lobby.advance(guest, { round: ROUNDS })).status).toBe(200);
    expect((await lobby.document()).status).toBe("waiting");

    const late = await lobby.advance(host, { round: ROUNDS });

    expect(late.status).toBe(200);
    expect(late.body.status).toBe("waiting");
    expect((await lobby.document()).status).toBe("waiting");
  });
  it("tells someone outside the lobby nothing", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();

    const res = await request
      .post(`/api/lobby/advancelobby/${lobby.lobbyId}`)
      .set("Cookie", fixtures.basic.cookie)
      .send({ round: 1 });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Lobby not found" });
  });
});

describe("an advance request for the round that is open", () => {
  it("is still refused while the round may not end", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();

    const res = await lobby.advance(lobby.host, { round: 1 });

    expect(res.status).toBe(409);
  });
});
