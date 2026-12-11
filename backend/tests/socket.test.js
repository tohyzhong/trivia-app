import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  connectClient,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";
import { fixtures } from "./helpers/users.js";

describe("socket server", () => {
  let server;
  let client;

  afterEach(async () => {
    client?.close();
    await server?.close();
  });

  it("authenticates a client by its session cookie and confirms joining a lobby room", async () => {
    server = await startSocketServer();
    client = await connectClient(server.url, fixtures.basic.cookie);

    const lobbyId = randomUUID();
    const joined = waitFor(client, "lobbyJoined");
    client.emit("joinLobby", lobbyId);

    expect(await joined).toBe(lobbyId);
  });

  it("keeps serving after a client emits an unknown event without an acknowledgement", async () => {
    server = await startSocketServer();
    client = await connectClient(server.url, fixtures.basic.cookie);

    client.emit("pingCheck");

    const lobbyId = randomUUID();
    const joined = waitFor(client, "lobbyJoined");
    client.emit("joinLobby", lobbyId);
    expect(await joined).toBe(lobbyId);
    const second = await connectClient(server.url, fixtures.admin.cookie);
    second.close();
  });
});
