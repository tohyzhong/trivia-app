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

    const joined = waitFor(client, "lobbyJoined");
    client.emit("joinLobby", "room-1");

    expect(await joined).toBe("room-1");
  });

  it("keeps serving after a client emits an unknown event without an acknowledgement", async () => {
    server = await startSocketServer();
    client = await connectClient(server.url, fixtures.basic.cookie);

    client.emit("pingCheck");

    const joined = waitFor(client, "lobbyJoined");
    client.emit("joinLobby", "room-1");
    expect(await joined).toBe("room-1");
    const second = await connectClient(server.url, fixtures.admin.cookie);
    second.close();
  });
});
