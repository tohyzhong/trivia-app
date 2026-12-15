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

// The lobby screen is out of scope here: it only lists the chat it is given.
vi.mock("../../src/components/game/gamelobby/GameLobby", () => ({
  default: ({ lobbyChat }) => (
    <ul>
      {lobbyChat.map((entry, index) => (
        <li key={index}>{String(entry.message)}</li>
      ))}
    </ul>
  )
}));

const lobbyDetails = {
  status: "waiting",
  players: {},
  joinRequests: {},
  gameType: "solo-classic",
  gameSettings: {},
  gameState: null,
  chatMessages: [{ sender: "alice", message: "first" }]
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
        <MemoryRouter initialEntries={["/lobby/abc123"]}>
          <Routes>
            <Route path="/lobby/:lobbyId" element={<LobbyHandler />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );
  });
}

describe("lobby chat events", () => {
  it("appends a single new message to the history already shown", async () => {
    await renderLobby();

    await act(async () =>
      fakeSocket.fire("updateChat", {
        chatMessage: { sender: "bob", message: "second" }
      })
    );

    expect(screen.getByText("first")).toBeInTheDocument();
    expect(screen.getByText("second")).toBeInTheDocument();
  });

  it("replaces the history when an event carries the full list", async () => {
    await renderLobby();

    await act(async () =>
      fakeSocket.fire("updateChat", {
        chatMessages: [{ sender: "system", message: "bob joined" }]
      })
    );

    expect(screen.queryByText("first")).not.toBeInTheDocument();
    expect(screen.getByText("bob joined")).toBeInTheDocument();
  });
});
