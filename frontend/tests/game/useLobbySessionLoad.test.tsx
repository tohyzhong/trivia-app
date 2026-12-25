import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store";
import { setStatusRedux } from "../../src/redux/lobbySlice";
import { createFakeSocket } from "./fakeSocket";
import {
  lobbyDetails,
  openSession,
  pick,
  resetStore,
  snapshot,
  state,
  stubLobby,
  where
} from "./lobbySessionHarness";

vi.mock("../../src/context/useSocket", async () => {
  const { createContext, useContext } = await import("react");
  const TestSocket = createContext(null);
  return { TestSocket, useSocket: () => useContext(TestSocket) };
});

let socket = createFakeSocket();

// A fetch the test answers by hand, so the screen can go away while the request is out.
function pendingFetch() {
  let answer: (response: unknown) => void;
  let fail: (error: Error) => void;
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise((resolve, reject) => {
          answer = resolve;
          fail = reject;
        })
    )
  );
  return {
    answer: (body = {}, ok = true) =>
      answer({ ok, json: async () => ({ lobbyDetails, ...body }) }),
    fail: (error) => fail(error)
  };
}

const refuse = (body) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, json: async () => body }))
  );

beforeEach(() => {
  socket = createFakeSocket();
  stubLobby();
  resetStore();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("loading the lobby", () => {
  it("asks the server to connect the signed-in player, with their cookies", async () => {
    await openSession(socket);

    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(url).toMatch(/\/api\/lobby\/connect\/abc123$/);
    expect(options).toEqual({
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-token": "test-csrf-token"
      },
      credentials: "include",
      body: JSON.stringify({ player: "alice" })
    });
  });

  it("shows the status and the pick the lobby answers with", async () => {
    socket = createFakeSocket({ connected: false });
    stubLobby({
      status: "in-progress",
      gameState: { ...state(3, 1), ownSelection: pick(2) }
    });

    const { result } = await openSession(socket);

    expect(store.getState().lobby.status).toBe("in-progress");
    expect(result.current.gameState.currentQuestion).toBe(1);
    expect(result.current.gameState.ownSelection).toEqual(pick(2));
  });

  it("asks nothing before there is a signed-in player", async () => {
    resetStore("");

    await openSession(socket);

    expect(fetch).not.toHaveBeenCalled();
  });

  it("asks nothing before there is a lobby", async () => {
    await openSession(socket, null);

    expect(fetch).not.toHaveBeenCalled();
  });

  it("loads the new lobby, and its state replaces the old lobby's even when numbered lower", async () => {
    socket.answerResync(snapshot(state(9, 2)));
    const { result, rerender } = await openSession(socket);
    expect(result.current.gameState.currentQuestion).toBe(2);

    stubLobby({ gameState: state(1, 7) });
    rerender({ id: "xyz789" });
    await act(async () => {});

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetch).mock.calls[0][0]).toMatch(/connect\/xyz789$/);
    expect(result.current.gameState.currentQuestion).toBe(7);
  });

  it("is ready only once the lobby has loaded and the server has answered", async () => {
    const request = pendingFetch();
    const { result, rerender } = await openSession(socket);
    expect(result.current.ready).toBe(false);

    await act(async () => request.answer());
    expect(result.current.ready).toBe(true);

    pendingFetch();
    rerender({ id: "xyz789" });
    await act(async () => {});
    expect(result.current.ready).toBe(false);
  });
});

describe("when the lobby cannot be loaded", () => {
  it("goes home with the reason the server gives, and forgets the lobby", async () => {
    refuse({ message: "Lobby is full" });

    await openSession(socket);

    expect(where().pathname).toBe("/");
    expect(store.getState().error).toMatchObject({
      errorMessage: "Lobby is full",
      success: false
    });
    expect(store.getState().lobby.lobbyId).toBeNull();
  });

  it("goes home with no reason when the server gives none", async () => {
    refuse({});

    await openSession(socket);

    expect(where().pathname).toBe("/");
    expect(store.getState().error).toMatchObject({
      errorMessage: "",
      success: false
    });
  });

  it("goes home with a general message when the request fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      })
    );

    await openSession(socket);

    expect(where().pathname).toBe("/");
    expect(store.getState().error).toMatchObject({
      success: false,
      errorMessage:
        "Error fetching lobby details. Contact support if you believe this is an error."
    });
    expect(store.getState().lobby.lobbyId).toBeNull();
  });
});

describe("when the screen goes away while the lobby loads", () => {
  it("does not show the lobby's status afterwards", async () => {
    store.dispatch(setStatusRedux("waiting"));
    const request = pendingFetch();
    const { unmount } = await openSession(socket);
    unmount();

    await act(async () => request.answer());

    expect(store.getState().lobby.status).toBe("waiting");
  });

  it("does not forget the lobby when the request then fails", async () => {
    const request = pendingFetch();
    const { unmount } = await openSession(socket);
    unmount();

    await act(async () => request.fail(new Error("late failure")));

    expect(store.getState().lobby.lobbyId).toBe("abc123");
  });

  it("does not forget the lobby when the server then refuses", async () => {
    const request = pendingFetch();
    const { unmount } = await openSession(socket);
    unmount();

    await act(async () => request.answer({ message: "Lobby is full" }, false));

    expect(store.getState().lobby.lobbyId).toBe("abc123");
  });
});
