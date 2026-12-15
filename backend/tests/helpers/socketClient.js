// Exercises socket.js itself (handshake, rooms); route emits go through the mocked socket module.
import http from "node:http";
import { vi } from "vitest";
import { CURRENT_CLIENT } from "./testApp.js";

/**
 * Starts the real Socket.IO server (socket.js, which the suite otherwise replaces with a fake)
 * on a free port. `close()` shuts the server and its connections down.
 */
export async function startSocketServer() {
  const { initSocket } = await vi.importActual("../../socket.js");
  const httpServer = http.createServer();
  const io = initSocket(httpServer);
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  return {
    io,
    url: `http://127.0.0.1:${httpServer.address().port}`,
    close: () => new Promise((resolve) => io.close(resolve))
  };
}

/** Resolves with the first payload of `event`, or rejects after `ms`. */
export function waitFor(client, event, ms = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`timeout waiting for ${event}`)),
      ms
    );
    client.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

/** Events a client collects, so a test can tell "nothing arrived" from "not yet". */
export const collect = (client, event) => {
  const received = [];
  client.on(event, (payload) => received.push(payload));
  return received;
};

/** A round trip on the client's own connection: the server has handled everything it sent before. */
export const settle = (client) =>
  new Promise((resolve) => client.emit("time", resolve));

/**
 * A socket.io-client that has not connected yet; `origin` adds the header a browser would send, and
 * `auth` is the handshake payload (the current build id unless a test names another).
 */
export async function newClient(
  url,
  cookie,
  origin,
  auth = { clientVersion: CURRENT_CLIENT }
) {
  const { io } = await import("socket.io-client");
  return io(url, {
    auth,
    extraHeaders: { Cookie: cookie, ...(origin && { Origin: origin }) },
    transports: ["websocket"],
    forceNew: true,
    reconnection: false
  });
}

/** Connects a real socket.io-client authenticated with a session cookie, such as `user.cookie`. */
export async function connectClient(url, cookie, origin) {
  const client = await newClient(url, cookie, origin);
  await waitFor(client, "connect");
  return client;
}
