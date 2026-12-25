import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import { createFakeSocket } from "./fakeSocket";
import { dropAndReconnect, resetStore } from "./lobbySessionHarness";
import { calls, everyone, openLobby, press, server } from "./resultsHarness";

const socket = createFakeSocket();
vi.mock("../../src/context/useSocket", () => ({ useSocket: () => socket }));
vi.mock("../../src/utils/soundManager", () => ({
  playClickSound: vi.fn(),
  switchBackgroundMusic: vi.fn()
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));

beforeEach(() => {
  calls.length = 0;
  server.refused = undefined;
  server.held = undefined;
  sessionStorage.clear();
  resetStore("alex");
});
afterEach(() => vi.unstubAllGlobals());

// The match ended while the connection was down: the server cleared everyone's readiness.
const afterTheMatch = {
  lobbyId: "abc123",
  status: "waiting",
  host: "alex",
  players: everyone(false),
  joinRequests: {},
  gameState: null,
  ownSelection: null,
  serverNow: new Date()
};

describe("Play again after a reconnect", () => {
  it("readies the player the server no longer has as ready, then starts", async () => {
    await openLobby({
      gameType: "solo-classic",
      host: "alex",
      players: everyone(true)
    });
    await dropAndReconnect(socket, afterTheMatch);

    await press("Play again");

    expect(calls).toEqual([
      "/api/lobby/ready/abc123",
      "/api/lobby/startlobby/abc123"
    ]);
  });
});
