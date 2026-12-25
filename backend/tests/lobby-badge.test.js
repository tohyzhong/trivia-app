import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser, loginAs } from "./helpers/users.js";

// A pending request holds what others will see once it is approved, so it must not go stale.

async function signedIn(profile) {
  const { username } = await createUser({ profile });
  return { username, cookie: await loginAs(request, { username }) };
}

const post = (player, path, body = {}) =>
  request.post(path).set("Cookie", player.cookie).send(body);

const lobbyOf = (lobbyId) => Lobby.collection.findOne({ lobbyId });

/** A lobby of `host`'s that an account ready to prestige has asked to join. */
async function asked() {
  // the builder seeds the category the create route starts on
  await createLobby({ members: 1, type: "versus-classic" });
  const host = await signedIn();
  const climber = await signedIn({
    progress: { level: 50, xp: 0, prestige: 0, v: 1 }
  });
  const { body } = await post(host, "/api/lobby/create", {
    gameType: "versus-classic",
    player: host.username
  });
  await post(climber, `/api/lobby/requestjoin/${body.lobbyId}`);
  return { host, climber, lobbyId: body.lobbyId };
}

describe("a join request of a player who takes a prestige", () => {
  it("takes the new badge, seats nobody, and the room is told", async () => {
    const { host, climber, lobbyId } = await asked();
    socketFake.reset();

    await post(climber, "/api/profile/prestige");

    const lobby = await lobbyOf(lobbyId);
    expect(lobby.joinRequests[climber.username]).toMatchObject({
      level: 1,
      prestige: 1
    });
    expect(Object.keys(lobby.players)).toEqual([host.username]);
    const told = socketFake.emitted.filter(
      ({ event }) => event === "updateJoinRequests"
    );
    expect(told.map(({ room }) => room)).toEqual([lobbyId]);
    expect(told[0].payload[climber.username].prestige).toBe(1);

    await post(host, `/api/lobby/approve/${lobbyId}`, {
      usernameToApprove: climber.username
    });
    const approved = await lobbyOf(lobbyId);
    expect(approved.players[climber.username].prestige).toBe(1);
  });

  // The request is no part of the match being played.
  it("takes it too while the lobby's match runs", async () => {
    const { climber, lobbyId } = await asked();
    await Lobby.collection.updateOne(
      { lobbyId },
      { $set: { "gameState.phase": "OPEN" } }
    );

    await post(climber, "/api/profile/prestige");

    const lobby = await lobbyOf(lobbyId);
    expect(lobby.joinRequests[climber.username].prestige).toBe(1);
    expect(lobby.players[climber.username]).toBeUndefined();
  });

  it("is not made for a member", async () => {
    const climber = await signedIn({
      progress: { level: 50, xp: 0, prestige: 0, v: 1 }
    });
    await Lobby.collection.insertOne({
      lobbyId: "SEATED",
      host: climber.username,
      gameState: { phase: "LOBBY" },
      players: { [climber.username]: { ready: false } }
    });

    await post(climber, "/api/profile/prestige");

    const lobby = await lobbyOf("SEATED");
    expect(lobby.players[climber.username].prestige).toBe(1);
    expect(lobby.joinRequests?.[climber.username]).toBeUndefined();
  });
});
