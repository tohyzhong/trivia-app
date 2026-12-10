import { afterEach, describe, expect, it } from "vitest";
import { connectClient, startSocketServer } from "./helpers/socketClient.js";
import { fixtures } from "./helpers/users.js";

describe("socket handshake", () => {
  let server;
  const clients = [];

  const connect = async (cookie, origin) => {
    const client = await connectClient(server.url, cookie, origin);
    clients.push(client);
    return client;
  };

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
  });
});
