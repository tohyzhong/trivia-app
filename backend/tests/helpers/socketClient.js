// Exercises socket.js itself (handshake, rooms); route emits go through the mocked socket module.
import http from "node:http";
import { vi } from "vitest";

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

/** Connects a real socket.io-client authenticated with a session cookie, such as `user.cookie`. */
export async function connectClient(url, cookie) {
  const { io } = await import("socket.io-client");
  const client = io(url, {
    extraHeaders: { Cookie: cookie },
    transports: ["websocket"],
    forceNew: true
  });
  await waitFor(client, "connect");
  return client;
}
