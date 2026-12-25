import { afterEach, describe, expect, it } from "vitest";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { connectClient, startSocketServer } from "./helpers/socketClient.js";
import { createUser } from "./helpers/users.js";
import Lobby from "../models/Lobby.js";

describe("resync", () => {
  let server;
  const clients = [];

  const connect = async (cookie) => {
    server ??= await startSocketServer();
    const client = await connectClient(server.url, cookie);
    clients.push(client);
    return client;
  };

  afterEach(async () => {
    clients.splice(0).forEach((client) => client.close());
    await server?.close();
    server = undefined;
  });

  it("gives a client that missed the reveal the closed round", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players;
    await lobby.start();
    await lobby.submit(host, 1);
    await lobby.submit(guest, 2);
    // Every player locked in: the round closes without waiting for the clock.
    await lobby.lock(host);
    await lobby.lock(guest);
    const client = await connect(guest.cookie);

    const { gameState, serverNow } = await client.emitWithAck("resync");

    expect(gameState.answerRevealed).toBe(true);
    expect(gameState.question.correctOption).toBe(await lobby.correctOption());
    expect(gameState.playerStates[host.username].selectedOption).toBe(1);
    expect(gameState.playerStates[guest.username].selectedOption).toBe(2);
    expect(typeof gameState.v).toBe("number");
    expect(Date.parse(serverNow)).toBeGreaterThan(0);
  });

  it("shows the open round without the answer key or any pick", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players;
    await lobby.start();
    await lobby.submit(host, 1);
    const client = await connect(guest.cookie);

    const { gameState } = await client.emitWithAck("resync");

    expect(gameState.answerRevealed).toBeFalsy();
    expect(gameState.question.correctOption).toBeUndefined();
    expect(gameState.playerStates[host.username].submitted).toBe(true);
    expect(gameState.playerStates[host.username]).not.toHaveProperty(
      "selectedOption"
    );
  });

  it("gives the caller its own pick in the open round, and only its own", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players;
    await lobby.start();
    await lobby.submit(host, 1);
    await lobby.submit(guest, 3);

    const mine = await (await connect(host.cookie)).emitWithAck("resync");
    const theirs = await (await connect(guest.cookie)).emitWithAck("resync");

    expect(mine.ownSelection.option).toBe(1);
    expect(theirs.ownSelection.option).toBe(3);
  });

  it("names the lobby it answers for, and none for a player in no lobby", async () => {
    const lobby = await createLobby({ members: 2 });
    const stranger = await createUser();
    const member = await connect(lobby.players[1].cookie);
    const outsider = await connect(stranger.cookie);

    expect((await member.emitWithAck("resync")).lobbyId).toBe(lobby.lobbyId);
    expect((await outsider.emitWithAck("resync")).lobbyId).toBeNull();
  });

  it("says whether the lobby is waiting or in a match, and nothing for a player in none", async () => {
    const lobby = await createLobby({ members: 2 });
    const stranger = await createUser();
    const member = await connect(lobby.host.cookie);
    const outsider = await connect(stranger.cookie);

    expect((await member.emitWithAck("resync")).status).toBe("waiting");
    await lobby.start();
    expect((await member.emitWithAck("resync")).status).toBe("in-progress");
    expect((await outsider.emitWithAck("resync")).status).toBeNull();
  });

  // What changed in the lobby while the connection was down is not broadcast again.
  it("carries the lobby's roster, host, settings and join requests", async () => {
    const lobby = await createLobby({ members: 2 });
    const stored = await Lobby.findOne({ lobbyId: lobby.lobbyId }).lean();
    const client = await connect(lobby.host.cookie);

    const answer = await client.emitWithAck("resync");

    expect(Object.keys(answer.players)).toEqual(
      lobby.players.map(({ username }) => username)
    );
    expect(answer.host).toBe(lobby.host.username);
    expect(answer.gameSettings).toEqual(
      JSON.parse(JSON.stringify(stored.gameSettings))
    );
    expect(answer.joinRequests).toEqual(stored.joinRequests ?? {});
  });

  it("gives a non-member no game state", async () => {
    await createLobby({ members: 2 });
    const stranger = await createUser();
    const client = await connect(stranger.cookie);

    const answer = await client.emitWithAck("resync");

    expect(answer.gameState).toBeNull();
    expect(Date.parse(answer.serverNow)).toBeGreaterThan(0);
  });

  it("bounds a rapid burst of requests", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const client = await connect(lobby.host.cookie);

    const answers = [];
    for (let i = 0; i < 30; i++)
      answers.push(await client.emitWithAck("resync"));

    const limited = answers.filter((answer) => answer.retryAfter > 0);
    expect(limited.length).toBeGreaterThan(0);
    expect(answers[0].gameState).not.toBeNull();
    expect(limited[0].gameState).toBeUndefined();
  });
});
