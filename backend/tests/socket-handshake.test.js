import { afterEach, describe, expect, it } from "vitest";
import {
  connectClient,
  newClient,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";
import { fixtures } from "./helpers/users.js";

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
