import React from "react";
import { act, renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { setLobby } from "../../src/redux/lobbySlice";
import { useLobbySession } from "../../src/hooks/useLobbySession";
import { LocationSpy } from "./locationSpy";
import { TestSocket } from "../../src/context/SocketContext";

// The test file that imports this one replaces the socket context, so each rendered tab gets its own socket.

export const lobbyDetails = {
  status: "in-progress",
  players: { alice: { profilePicture: "a.png" } },
  host: "alice",
  joinRequests: {},
  gameType: "solo-classic",
  gameSettings: { timePerQuestion: 20, numQuestions: 5 },
  gameState: null,
  chatMessages: []
};

export const state = (v, currentQuestion) => ({ v, currentQuestion });

export const snapshot = (gameState, extra = {}) => ({
  lobbyId: "abc123",
  gameState,
  ownSelection: null,
  serverNow: "2026-01-01T00:00:00.000Z",
  ...extra
});

export const pick = (option, locked = true) => ({
  round: 2,
  option,
  at: null,
  locked
});

export const stubLobby = (
  details = {},
  serverNow = "2026-01-01T00:00:00.000Z"
) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        lobbyDetails: { ...lobbyDetails, ...details },
        serverNow
      })
    }))
  );

const seen = { current: null };

/** Where the router is now; the lobby screen sits at /play/:id and leaving it unmounts the hook. */
export const where = () => seen.current;

const wrapperFor =
  (tabSocket) =>
  ({ children }) => (
    <Provider store={store}>
      <TestSocket.Provider value={tabSocket}>
        <MemoryRouter initialEntries={["/play/abc123"]}>
          <LocationSpy onLocation={(location) => (seen.current = location)} />
          <Routes>
            <Route path="/play/:id" element={children} />
            <Route path="*" element={null} />
          </Routes>
        </MemoryRouter>
      </TestSocket.Provider>
    </Provider>
  );

/** Renders the session for a lobby id. */
export async function openSession(tabSocket, lobbyId = "abc123") {
  const view = renderHook(({ id }) => useLobbySession(id), {
    initialProps: { id: lobbyId },
    wrapper: wrapperFor(tabSocket)
  });
  await act(async () => {});
  return view;
}

export async function dropAndReconnect(tabSocket, reply) {
  tabSocket.connected = false;
  await act(async () => tabSocket.fire("disconnect", "transport close"));
  tabSocket.answerResync(reply);
  tabSocket.connected = true;
  await act(async () => tabSocket.fire("connect"));
}

/** The store as the lobby screen finds it: a player signed in, a lobby chosen. */
export function resetStore(username = "alice") {
  store.dispatch(
    setUser({
      username,
      email: "",
      verified: true,
      chatBan: false,
      gameBan: false,
      role: "user"
    })
  );
  store.dispatch(
    setLobby({
      lobbyId: "abc123",
      categories: ["history"],
      currency: 0,
      powerups: {},
      status: "waiting"
    })
  );
}
