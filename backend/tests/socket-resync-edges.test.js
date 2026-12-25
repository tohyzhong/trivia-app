import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import {
  connectClient,
  settle,
  startSocketServer
} from "./helpers/socketClient.js";
import { createUser } from "./helpers/users.js";

describe("resync edges", () => {
  let server;
  const clients = [];

  const connect = async (cookie) => {
    server ??= await startSocketServer();
    const client = await connectClient(server.url, cookie);
    clients.push(client);
    return client;
  };

  afterEach(async () => {
    vi.restoreAllMocks();
    clients.splice(0).forEach((client) => client.close());
    await server?.close();
    server = undefined;
  });

  it("counts a request that asks for no answer against nothing", async () => {
    const lobby = await createLobby({ members: 2 });
    const client = await connect(lobby.host.cookie);

    for (let i = 0; i < 12; i++) client.emit("resync");
    await settle(client);
    const answer = await client.emitWithAck("resync");

    expect(answer.retryAfter).toBeUndefined();
    expect(answer.lobbyId).toBe(lobby.lobbyId);
  });

  it("bounds each player on their own: one player's burst does not stop another", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players;
    const first = await connect(host.cookie);
    const second = await connect(guest.cookie);

    // 10 requests in 10 s are answered; sent together, none can fall into a later window.
    const burst = await Promise.all(
      Array.from({ length: 12 }, () => first.emitWithAck("resync"))
    );
    const other = await second.emitWithAck("resync");

    expect(burst.filter((answer) => answer.retryAfter > 0)).toHaveLength(2);
    expect(other.retryAfter).toBeUndefined();
    expect(other.lobbyId).toBe(lobby.lobbyId);
  });

  it("answers an error, and no lobby, when the lobby cannot be read", async () => {
    const stranger = await createUser();
    const client = await connect(stranger.cookie);
    await settle(client);
    const read = Lobby.collection.findOne.bind(Lobby.collection);
    const failure = new Error("database down");
    vi.spyOn(Lobby.collection, "findOne").mockImplementation((...args) =>
      args[1]?.projection?.gameState ? Promise.reject(failure) : read(...args)
    );
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});

    const answer = await client.emitWithAck("resync");

    expect(answer.error).toBeTruthy();
    expect(answer).not.toHaveProperty("lobbyId");
    expect(answer).not.toHaveProperty("gameState");
    expect(errors).toHaveBeenCalled();
  });

  it("carries an empty join-requests object when the lobby has none", async () => {
    // One player only: no join request was ever made, so the lobby stores no field at all.
    const lobby = await createLobby({ members: 1 });
    const client = await connect(lobby.host.cookie);

    const answer = await client.emitWithAck("resync");

    expect(answer.joinRequests).toEqual({});
  });
});
