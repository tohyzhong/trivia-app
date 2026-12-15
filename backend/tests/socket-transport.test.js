import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import {
  connectClient,
  settle,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";
import { CURRENT_CLIENT } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

describe("socket transport and connection", () => {
  let server;
  const clients = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    clients.splice(0).forEach((client) => client.close());
    await server?.close();
    server = undefined;
  });

  it("connects a client whose network allows only polling", async () => {
    server = await startSocketServer();
    const { io } = await import("socket.io-client");
    const client = io(server.url, {
      auth: { clientVersion: CURRENT_CLIENT },
      extraHeaders: { Cookie: fixtures.basic.cookie },
      transports: ["polling"],
      forceNew: true,
      reconnection: false
    });
    clients.push(client);

    await waitFor(client, "connect");

    expect(client.io.engine.transport.name).toBe("polling");
  });

  it("lets a browser on the frontend origin read the polling answer with its cookie", async () => {
    server = await startSocketServer();
    // The set-up lets only the breached-password lookup call out; this test calls its own server.
    vi.unstubAllGlobals();

    const res = await fetch(
      `${server.url}/socket.io/?EIO=4&transport=polling`,
      {
        headers: { Origin: process.env.FRONTEND_URL }
      }
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(
      process.env.FRONTEND_URL
    );
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("keeps serving after a client asks for the server time without an acknowledgement", async () => {
    server = await startSocketServer();
    const client = await connectClient(server.url, fixtures.basic.cookie);
    clients.push(client);

    // An exception thrown by a handler is uncaught and stops the process.
    const crashes = [];
    const record = (error) => crashes.push(error);
    process.on("uncaughtException", record);

    let serverNow;
    try {
      client.emit("time");
      ({ serverNow } = await new Promise((resolve) =>
        client.emit("time", resolve)
      ));
    } finally {
      process.off("uncaughtException", record);
    }

    expect(crashes).toEqual([]);
    expect(Date.parse(serverNow)).toBeGreaterThan(0);
  });

  it("connects a player who is in no lobby without logging an error", async () => {
    const stranger = await createUser();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const read = Lobby.collection.findOne.bind(Lobby.collection);
    const reads = [];
    vi.spyOn(Lobby.collection, "findOne").mockImplementation((...args) => {
      const result = read(...args);
      reads.push(result);
      return result;
    });
    server = await startSocketServer();

    const client = await connectClient(server.url, stranger.cookie);
    clients.push(client);
    await vi.waitFor(() => expect(reads).toHaveLength(1));
    expect(await reads[0]).toBeNull();
    await settle(client);
    await new Promise((resolve) => setImmediate(resolve));

    expect(errors).not.toHaveBeenCalled();
  });
});
