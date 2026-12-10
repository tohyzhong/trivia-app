import { afterEach, describe, expect, it, vi } from "vitest";
import { createLobby } from "./helpers/lobbyBuilder.js";
import {
  connectClient,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";
import { fixtures } from "./helpers/users.js";

let server;
const clients = [];

const connect = async (cookie, origin) => {
  const client = await connectClient(server.url, cookie, origin);
  clients.push(client);
  return client;
};

describe("socket server", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    clients.splice(0).forEach((client) => client.close());
    await server?.close();
  });

  describe("rooms", () => {
    it("delivers a lobby event to a player who is put in the room after connecting", async () => {
      const { lobbyId } = await createLobby({ members: 2 });
      server = await startSocketServer();
      const late = await connect(fixtures.basic.cookie);
      const gets = waitFor(late, "ping");

      server.io.in(`user:${fixtures.basic.username}`).socketsJoin(lobbyId);
      server.io.to(lobbyId).emit("ping", 1);

      expect(await gets).toBe(1);
    });
  });
});
