import { describe, expect, it, vi } from "vitest";
import { CLIENT_PROTOCOL } from "../../src/utils/clientVersion";

const { io } = vi.hoisted(() => ({ io: vi.fn(() => ({})) }));
vi.mock("socket.io-client", () => ({ io }));

describe("the app's socket", () => {
  it("tries polling when the websocket attempt fails", async () => {
    await import("../../src/context/SocketContext.tsx");

    const [, options] = io.mock.calls[0];
    expect(options.transports).toEqual(["websocket", "polling"]);
    expect(options.tryAllTransports).toBe(true);
    expect(options.withCredentials).toBe(true);
  });

  it("names the build in the handshake", async () => {
    await import("../../src/context/SocketContext.tsx");

    const [, options] = io.mock.calls[0];
    expect(options.auth).toEqual({ clientVersion: CLIENT_PROTOCOL });
  });
});
