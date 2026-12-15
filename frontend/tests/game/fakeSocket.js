import { vi } from "vitest";

const emptySnapshot = (lobbyId) => ({
  lobbyId,
  gameState: null,
  ownSelection: null,
  serverNow: new Date()
});

/**
 * A socket the test drives by hand: `fire` plays the server's part, and `answerResync` sets what the
 * server answers to `resync` (one reply, or a function giving the reply for each call).
 */
export function createFakeSocket({
  connected = true,
  lobbyId = "abc123"
} = {}) {
  const listeners = new Map();
  const socket = {
    connected,
    on: (event, handler) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(handler);
      return socket;
    },
    off: (event, handler) => {
      if (handler) listeners.get(event)?.delete(handler);
      else listeners.delete(event);
      return socket;
    },
    emit: vi.fn(),
    connect: vi.fn(),
    emitWithAck: vi.fn(async () => emptySnapshot(lobbyId)),
    fire: (event, ...args) =>
      [...(listeners.get(event) ?? [])].forEach((handler) => handler(...args)),
    answerResync: (reply) =>
      socket.emitWithAck.mockImplementation(async () =>
        typeof reply === "function" ? reply() : reply
      )
  };
  return socket;
}
