import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import LobbyHandler from "../../src/components/game/LobbyHandler.tsx";
import { BLOCKED_AFTER_ERRORS } from "../../src/hooks/useLobbyConnection.ts";
import { createFakeSocket } from "./fakeSocket";

let fakeSocket = createFakeSocket();

vi.mock("../../src/context/SocketContext", () => ({
  useSocket: () => fakeSocket
}));

vi.mock("../../src/components/game/gamelobby/GameLobby", () => ({
  default: () => <p>Lobby screen</p>
}));

const lobbyDetails = {
  status: "waiting",
  players: {},
  joinRequests: {},
  gameType: "solo-classic",
  gameSettings: {},
  gameState: null,
  chatMessages: []
};

async function renderLobby() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ lobbyDetails, serverNow: new Date() })
    }))
  );
  store.dispatch(setUser({ username: "alice", verified: true, banned: false }));
  await act(async () => {
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/play/abc123"]}>
          <Routes>
            <Route path="/play/:lobbyId" element={<LobbyHandler />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );
  });
}

describe("lobby screen and the socket connection", () => {
  beforeEach(() => {
    fakeSocket = createFakeSocket({ connected: false });
  });

  it("shows the lobby once the socket connects after the lobby answered", async () => {
    await renderLobby();
    expect(screen.queryByText("Lobby screen")).not.toBeInTheDocument();
    expect(screen.getByText("Connecting to the lobby . . .")).toBeVisible();

    fakeSocket.connected = true;
    await act(async () => fakeSocket.fire("connect"));

    expect(screen.getByText("Lobby screen")).toBeInTheDocument();
  });

  it("shows the loader again while the socket is down", async () => {
    fakeSocket = createFakeSocket({ connected: true });
    await renderLobby();
    expect(screen.getByText("Lobby screen")).toBeInTheDocument();

    fakeSocket.connected = false;
    await act(async () => fakeSocket.fire("disconnect", "transport close"));

    expect(screen.queryByText("Lobby screen")).not.toBeInTheDocument();
    expect(
      screen.getByText("Connection lost. Reconnecting . . .")
    ).toBeVisible();
  });

  it("says what is wrong when the connection stays blocked, and tries again on request", async () => {
    await renderLobby();

    await act(async () => {
      for (let attempt = 0; attempt < BLOCKED_AFTER_ERRORS; attempt++) {
        fakeSocket.fire("connect_error", new Error("websocket error"));
      }
    });
    expect(screen.getByText("Can't reach the game server")).toBeVisible();
    expect(screen.queryByText(/Loading Lobby/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(fakeSocket.connect).toHaveBeenCalled();
  });
});
