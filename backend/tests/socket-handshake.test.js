import { afterEach, describe, expect, it, vi } from "vitest";
import {
  connectClient,
  newClient,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { fixtures, guestSession } from "./helpers/users.js";

describe("socket handshake", () => {
  let server;
  const clients = [];

  const connect = async (cookie, origin) => {
    const client = await connectClient(server.url, cookie, origin);
    clients.push(client);
    return client;
  };
  // A round trip on the client's own connection: the server has handled everything it sent before.
  const settle = (client) =>
    new Promise((resolve) => client.emit("time", resolve));

  afterEach(async () => {
    vi.useRealTimers();
    clients.splice(0).forEach((client) => client.close());
    await server?.close();
  });

  describe("origin", () => {
    it("accepts the frontend origin and a client that sends none", async () => {
      server = await startSocketServer();

      const browser = await connect(
        fixtures.basic.cookie,
        process.env.FRONTEND_URL
      );
      const script = await connect(fixtures.admin.cookie);

      expect([browser.connected, script.connected]).toEqual([true, true]);
    });

    it("refuses a foreign origin", async () => {
      server = await startSocketServer();
      const client = await newClient(
        server.url,
        fixtures.basic.cookie,
        "https://evil.example"
      );
      clients.push(client);

      await waitFor(client, "connect_error");

      expect(client.connected).toBe(false);
    });
  });

  describe("a guest session", () => {
    it("is put in its own room and its lobby's room", async () => {
      const lobby = await createLobby({
        type: "solo-classic",
        members: 1,
        guest: true
      });
      server = await startSocketServer();

      const client = await connect(lobby.host.cookie);
      const reply = await new Promise((resolve) =>
        client.emit("resync", resolve)
      );

      expect(reply.lobbyId).toBe(lobby.lobbyId);
      await vi.waitFor(async () => {
        for (const room of [`user:${lobby.host.username}`, lobby.lobbyId]) {
          expect(await server.io.in(room).fetchSockets()).toHaveLength(1);
        }
      });
    });

    it("is refused once it has ended", async () => {
      const guest = await guestSession(request);
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(Date.now() + 121 * 60_000));
      server = await startSocketServer();
      const client = await newClient(server.url, guest.cookie);
      clients.push(client);

      const error = await waitFor(client, "connect_error");

      expect(error.message).toBe("Authentication error");
    });
  });

  describe("limits", () => {
    it("closes a connection that sends a message over 10 kB", async () => {
      server = await startSocketServer();
      const client = await connect(fixtures.basic.cookie);
      const closed = waitFor(client, "disconnect");

      client.emit("time", "x".repeat(20_000));

      expect(await closed).toMatch(/transport|close/);
    });
  });

  it("keeps serving after a client emits an unknown event without an acknowledgement", async () => {
    server = await startSocketServer();
    const client = await connect(fixtures.basic.cookie);

    client.emit("pingCheck");

    await expect(settle(client)).resolves.toBeDefined();
    await expect(connect(fixtures.admin.cookie)).resolves.toBeDefined();
  });
});
