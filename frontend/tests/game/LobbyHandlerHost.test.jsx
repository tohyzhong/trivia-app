import "@testing-library/jest-dom";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { createFakeSocket } from "./fakeSocket";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import LobbyHandler from "../../src/components/game/LobbyHandler.tsx";

const fakeSocket = createFakeSocket();

vi.mock("../../src/context/SocketContext", () => ({
  useSocket: () => fakeSocket
}));

// The lobby screen is out of scope here: it only shows who it was told is the host.
vi.mock("../../src/components/game/gamelobby/GameLobby", () => ({
  default: ({ host }) => <p>Host: {host}</p>
}));

const lobbyDetails = {
  status: "waiting",
  host: "alice",
  players: { alice: {} },
  joinRequests: {},
  gameType: "coop-classic",
  gameSettings: {},
  gameState: null,
  chatMessages: []
};

describe("lobby host", () => {
  it("is known from the connect reply, before any socket broadcast arrives", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ lobbyDetails, serverNow: new Date() })
      }))
    );
    store.dispatch(setUser({ username: "alice", verified: true }));

    await act(async () => {
      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={["/lobby/abc123"]}>
            <Routes>
              <Route path="/lobby/:lobbyId" element={<LobbyHandler />} />
            </Routes>
          </MemoryRouter>
        </Provider>
      );
    });

    expect(screen.getByText("Host: alice")).toBeInTheDocument();
  });
});
