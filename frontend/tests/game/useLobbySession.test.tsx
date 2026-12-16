import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store";
import { BLOCKED_AFTER_ERRORS } from "../../src/hooks/useLobbyConnection";
import { createFakeSocket } from "./fakeSocket";
import {
  dropAndReconnect,
  openSession,
  resetStore,
  snapshot,
  state,
  stubLobby,
  where
} from "./lobbySessionHarness";

// Each rendered tab gets its own socket through this context.
vi.mock("../../src/context/useSocket", async () => {
  const { createContext, useContext } = await import("react");
  const TestSocket = createContext(null);
  return { TestSocket, useSocket: () => useContext(TestSocket) };
});

let socket = createFakeSocket();

beforeEach(() => {
  socket = createFakeSocket();
  stubLobby({ status: "playing" });
  resetStore();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("lobby session", () => {
  it("asks the server for the current state when the socket is already connected", async () => {
    socket.answerResync(snapshot(state(4, 2)));

    const { result } = await openSession(socket);

    expect(socket.emitWithAck).toHaveBeenCalledWith("resync");
    expect(result.current.ready).toBe(true);
    expect(result.current.gameState.currentQuestion).toBe(2);
  });

  it("names the lobby as one path segment when it connects", async () => {
    await openSession(socket, "a/../b?c");

    expect(vi.mocked(fetch).mock.calls[0][0]).toContain(
      "/api/lobby/connect/a%2F..%2Fb%3Fc"
    );
  });

  it("ignores a frame whose counter is not newer than the one applied", async () => {
    socket.answerResync(snapshot(state(5, 2)));
    const { result } = await openSession(socket);

    await act(async () =>
      socket.fire("updateState", { gameState: state(7, 3) })
    );
    await act(async () =>
      socket.fire("updateState", { gameState: state(6, 2) })
    );
    await act(async () =>
      socket.fire("updateState", { gameState: state(7, 9) })
    );

    expect(result.current.gameState.currentQuestion).toBe(3);
  });

  it("shows the current round after a reconnect without a reload", async () => {
    socket.answerResync(snapshot(state(5, 2)));
    const { result } = await openSession(socket);

    socket.connected = false;
    await act(async () => socket.fire("disconnect", "transport close"));
    expect(result.current.ready).toBe(false);
    expect(result.current.connection).toBe("reconnecting");

    socket.answerResync(snapshot(state(9, 4)));
    socket.connected = true;
    await act(async () => socket.fire("connect"));

    expect(result.current.connection).toBe("connected");
    expect(result.current.ready).toBe(true);
    expect(result.current.gameState.currentQuestion).toBe(4);
  });

  it("asks again after the server says it is rate-limited", async () => {
    vi.useFakeTimers();
    // The server's retryAfter is whole seconds.
    socket.answerResync(() => ({ retryAfter: 2 }));
    const { result } = await openSession(socket);
    expect(result.current.ready).toBe(false);

    socket.answerResync(snapshot(state(5, 2)));
    await act(async () => vi.advanceTimersByTimeAsync(1999));
    expect(socket.emitWithAck).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTimeAsync(1));

    expect(socket.emitWithAck).toHaveBeenCalledTimes(2);
    expect(result.current.ready).toBe(true);
  });

  it("asks again after the server fails to answer", async () => {
    vi.useFakeTimers();
    socket.answerResync(() => ({ error: "resync failed" }));
    const { result } = await openSession(socket);
    expect(result.current.ready).toBe(false);

    socket.answerResync(snapshot(state(5, 2)));
    await act(async () => vi.advanceTimersByTimeAsync(2000));

    expect(result.current.ready).toBe(true);
  });

  it("stays on the lobby when the answer names it but holds no game state", async () => {
    const { result } = await openSession(socket);

    expect(result.current.ready).toBe(true);
    expect(result.current.status).toBe("playing");
  });

  it("shows a tab that was away the answer its account confirmed and locked in another tab", async () => {
    const confirmed = {
      round: 2,
      option: 1,
      at: "2026-01-01T00:00:10Z",
      locked: true
    };
    const awayTab = createFakeSocket({ connected: false });
    const { result } = await openSession(awayTab);
    expect(result.current.ready).toBe(false);

    awayTab.answerResync(snapshot(state(6, 2), { ownSelection: confirmed }));
    awayTab.connected = true;
    await act(async () => awayTab.fire("connect"));

    expect(result.current.gameState.ownSelection).toEqual(confirmed);
  });
});

describe("lobby session when the lobby changed state while the connection was down", () => {
  it.each([
    ["in-progress", "waiting"],
    ["waiting", "in-progress"]
  ])(
    "moves from %s to %s on the status the server's answer carries",
    async (before, after) => {
      stubLobby({ status: before });
      socket.answerResync(snapshot(state(5, 2)));
      const { result } = await openSession(socket);
      expect(result.current.status).toBe(before);

      await dropAndReconnect(socket, snapshot(state(9, 0), { status: after }));

      expect(result.current.status).toBe(after);
      expect(store.getState().lobby.status).toBe(after);
    }
  );

  it("clears the pick when the lobby is waiting again", async () => {
    const pick = { round: 2, option: 1, at: null, locked: true };
    socket.answerResync(snapshot(state(5, 2), { ownSelection: pick }));
    const { result } = await openSession(socket);
    expect(result.current.gameState.ownSelection).toEqual(pick);

    await dropAndReconnect(
      socket,
      snapshot(state(9, 0), { ownSelection: pick, status: "waiting" })
    );

    expect(result.current.gameState.ownSelection).toBeUndefined();
  });

  it("keeps the status it has when the answer is older than the state on screen", async () => {
    stubLobby({ status: "in-progress" });
    socket.answerResync(snapshot(state(5, 2)));
    const { result } = await openSession(socket);

    await dropAndReconnect(
      socket,
      snapshot(state(3, 0), { status: "waiting" })
    );

    expect(result.current.status).toBe("in-progress");
  });
});

describe("lobby session when the connection or membership changes", () => {
  it("says the connection is blocked after repeated failures and tries again on request", async () => {
    socket = createFakeSocket({ connected: false });
    const { result } = await openSession(socket);
    expect(result.current.connection).toBe("connecting");

    await act(async () => {
      for (let attempt = 0; attempt < BLOCKED_AFTER_ERRORS - 1; attempt++) {
        socket.fire("connect_error", new Error("websocket error"));
      }
    });
    expect(result.current.connection).toBe("connecting");

    await act(async () =>
      socket.fire("connect_error", new Error("websocket error"))
    );
    expect(result.current.connection).toBe("blocked");

    await act(async () => result.current.retry());

    expect(socket.connect).toHaveBeenCalled();
    expect(result.current.connection).toBe("connecting");
  });

  it("reconnects by itself when the server closes the connection, and blocks only if that keeps failing", async () => {
    const { result } = await openSession(socket);

    socket.connected = false;
    await act(async () => socket.fire("disconnect", "io server disconnect"));
    expect(socket.connect).toHaveBeenCalledTimes(1);
    expect(result.current.connection).toBe("reconnecting");

    await act(async () => {
      for (let attempt = 0; attempt < BLOCKED_AFTER_ERRORS; attempt++) {
        socket.fire("connect_error", new Error("closed"));
      }
    });
    expect(result.current.connection).toBe("blocked");
  });

  it("leaves the lobby when the server says the player is in none", async () => {
    await openSession(socket);
    expect(where().pathname).toBe("/play/abc123");

    await dropAndReconnect(socket, {
      lobbyId: null,
      gameState: null,
      ownSelection: null
    });

    expect(where().pathname).toBe("/play");
  });

  it("subscribes to lobby events once, however often the lobby changes", async () => {
    const on = vi.spyOn(socket, "on");
    await openSession(socket);

    await act(async () =>
      socket.fire("updateState", { gameState: state(5, 3) })
    );

    expect(
      on.mock.calls.filter(([event]) => event === "updateState")
    ).toHaveLength(1);
  });

  it("keeps its own pick when a snapshot is older than the state it has", async () => {
    const pick = (option) => ({ round: 2, option, at: null, locked: false });
    socket.answerResync(snapshot(state(5, 2), { ownSelection: pick(1) }));
    const { result } = await openSession(socket);

    socket.connected = false;
    await act(async () => socket.fire("disconnect", "transport close"));
    socket.answerResync(snapshot(state(3, 2), { ownSelection: pick(3) }));
    socket.connected = true;
    await act(async () => socket.fire("connect"));

    expect(result.current.gameState.ownSelection.option).toBe(1);
  });

  it("takes the pick from a snapshot of the same state, which is current", async () => {
    const pick = (option) => ({ round: 2, option, at: null, locked: true });
    socket.answerResync(snapshot(state(5, 2), { ownSelection: pick(1) }));
    const { result } = await openSession(socket);

    socket.connected = false;
    await act(async () => socket.fire("disconnect", "transport close"));
    socket.answerResync(snapshot(state(5, 2), { ownSelection: pick(2) }));
    socket.connected = true;
    await act(async () => socket.fire("connect"));

    expect(result.current.gameState.ownSelection.option).toBe(2);
  });
});
