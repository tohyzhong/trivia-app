import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { createFakeSocket } from "./fakeSocket";
import {
  dropAndReconnect,
  openSession,
  pick,
  resetStore,
  snapshot,
  state,
  stubLobby,
  where
} from "./lobbySessionHarness";

vi.mock("../../src/context/SocketContext", async () => {
  const { createContext, useContext } = await import("react");
  const TestSocket = createContext(null);
  return { TestSocket, useSocket: () => useContext(TestSocket) };
});

let socket = createFakeSocket();

beforeEach(() => {
  socket = createFakeSocket();
  stubLobby();
  resetStore();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("lobby events that change what the player sees", () => {
  it("shows the new status and keeps the player's pick while the lobby stays in a match", async () => {
    stubLobby({ status: "waiting" });
    socket.answerResync(snapshot(state(5, 2), { ownSelection: pick(1) }));
    const { result } = await openSession(socket);

    await act(async () =>
      socket.fire("updateStatus", { status: "in-progress" })
    );

    expect(result.current.status).toBe("in-progress");
    expect(store.getState().lobby.status).toBe("in-progress");
    expect(result.current.gameState.ownSelection).toEqual(pick(1));
  });

  it("takes the server's clock from a new frame and from a frame that carries only the clock", async () => {
    socket.answerResync(snapshot(state(5, 2)));
    const { result } = await openSession(socket);

    await act(async () =>
      socket.fire("updateState", { gameState: state(7, 3), serverNow: "S1" })
    );
    expect(result.current.serverNow).toBe("S1");
    expect(result.current.gameState.currentQuestion).toBe(3);

    await act(async () => socket.fire("updateState", { serverNow: "S3" }));
    expect(result.current.serverNow).toBe("S3");
  });

  it("keeps the server's clock when a frame is old or carries none", async () => {
    socket.answerResync(snapshot(state(5, 2)));
    const { result } = await openSession(socket);
    await act(async () =>
      socket.fire("updateState", { gameState: state(7, 3), serverNow: "S1" })
    );

    await act(async () =>
      socket.fire("updateState", { gameState: state(6, 2), serverNow: "S2" })
    );
    expect(result.current.serverNow).toBe("S1");

    await act(async () =>
      socket.fire("updateState", { gameState: state(8, 4) })
    );
    expect(result.current.serverNow).toBe("S1");
    expect(result.current.gameState.currentQuestion).toBe(4);
  });

  it("still ignores an old numbered frame after a frame that carries no number", async () => {
    socket.answerResync(snapshot(state(5, 2)));
    const { result } = await openSession(socket);

    await act(async () =>
      socket.fire("updateState", { gameState: { currentQuestion: 3 } })
    );
    await act(async () =>
      socket.fire("updateState", { gameState: state(4, 9) })
    );

    expect(result.current.gameState.currentQuestion).toBe(3);
  });

  it("shows the players, the host and each player's picture when the players change", async () => {
    const { result } = await openSession(socket);
    expect(result.current.profilePictures).toEqual({ alice: "a.png" });

    await act(async () =>
      socket.fire("updateUsers", {
        players: { alice: { profilePicture: "a.png" }, bob: {} },
        host: "bob"
      })
    );

    expect(result.current.users).toEqual({
      alice: { profilePicture: "a.png" },
      bob: {}
    });
    expect(result.current.host).toBe("bob");
    expect(result.current.profilePictures).toEqual({
      alice: "a.png",
      bob: ""
    });
  });

  it("shows new settings and new join requests", async () => {
    const { result } = await openSession(socket);
    const gameSettings = { timePerQuestion: 45, numQuestions: 12 };

    await act(async () => socket.fire("updateSettings", { gameSettings }));
    await act(async () =>
      socket.fire("updateJoinRequests", { carol: { profilePicture: "c.png" } })
    );

    expect(result.current.gameSettings).toEqual(gameSettings);
    expect(result.current.joinRequests).toEqual({
      carol: { profilePicture: "c.png" }
    });
  });

  it("shows the balance the server sends", async () => {
    await openSession(socket);

    await act(async () => socket.fire("updateCurrency", 250));

    expect(store.getState().lobby.currency).toBe(250);
  });

  it("shows a chat line that arrives before the lobby has loaded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {}))
    );
    const { result } = await openSession(socket);
    const first = { sender: "bob", message: "hi" };
    const second = { sender: "alice", message: "hello" };

    await act(async () => socket.fire("updateChat", { chatMessage: first }));
    expect(result.current.chat).toEqual([first]);

    await act(async () => socket.fire("updateChat", { chatMessage: second }));
    expect(result.current.chat).toEqual([first, second]);
  });
});

describe("lobby events that remove the player", () => {
  it("leaves the lobby when the server removes this player", async () => {
    await openSession(socket);

    await act(async () => socket.fire("updateKick", "alice"));

    expect(where().pathname).toBe("/play");
    expect(store.getState().lobby.lobbyId).toBeNull();
  });

  it("stays in the lobby when the server removes another player", async () => {
    await openSession(socket);

    await act(async () => socket.fire("updateKick", "bob"));

    expect(where().pathname).toBe("/play/abc123");
    expect(store.getState().lobby.lobbyId).toBe("abc123");
  });

  it("leaves the lobby when the player who signed in after the page opened is removed", async () => {
    await openSession(socket);
    await act(async () =>
      store.dispatch(setUser({ ...store.getState().user, username: "bob" }))
    );

    await act(async () => socket.fire("updateKick", "bob"));

    expect(where().pathname).toBe("/play");
  });

  it.each([
    [
      "a players update",
      "updateUsers",
      { players: { alice: {} }, host: "alice" }
    ],
    [
      "a chat line",
      "updateChat",
      { chatMessage: { sender: "b", message: "x" } }
    ]
  ])(
    "still leaves for the lobby the server names after %s",
    async (_, event, payload) => {
      await openSession(socket);
      await act(async () => socket.fire(event, payload));

      await dropAndReconnect(
        socket,
        snapshot(state(99, 1), { lobbyId: "other" })
      );

      expect(where().pathname).toBe("/play");
      expect(store.getState().lobby.lobbyId).toBeNull();
    }
  );
});

describe("lobby session wiring", () => {
  it("stops listening for lobby events once the screen is gone", async () => {
    const { unmount } = await openSession(socket);
    unmount();

    await act(async () => socket.fire("updateCurrency", 999));

    expect(store.getState().lobby.currency).toBe(0);
  });

  it("opens without a socket", async () => {
    const { result } = await openSession(null);

    expect(result.current.connection).toBe("connecting");
    expect(result.current.ready).toBe(false);
  });

  it("takes the server's clock from a snapshot, and keeps it when a snapshot carries none", async () => {
    const { result } = await openSession(socket);

    await dropAndReconnect(socket, snapshot(state(9, 0), { serverNow: "S9" }));
    expect(result.current.serverNow).toBe("S9");

    await dropAndReconnect(
      socket,
      snapshot(state(10, 1), { serverNow: undefined })
    );
    expect(result.current.serverNow).toBe("S9");
    expect(result.current.gameState.currentQuestion).toBe(1);
  });

  it("shows the state the server answers before the player's name is known", async () => {
    resetStore("");
    socket.answerResync(snapshot(state(5, 2)));

    const { result } = await openSession(socket);

    expect(result.current.gameState.currentQuestion).toBe(2);
  });
});
