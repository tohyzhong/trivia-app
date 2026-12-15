import "@testing-library/jest-dom";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { clearLobby } from "../../src/redux/lobbySlice.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import GameRoutes from "../../src/components/game/GameRoutes.tsx";

vi.mock("../../src/components/game/LobbyHandler", () => ({
  default: () => <p>Lobby screen</p>
}));
vi.mock("../../src/components/game/GameMainpage", () => ({
  default: () => <p>Play home</p>
}));
vi.mock("../../src/components/game/JoinLobbyHandler", () => ({
  default: () => <p>Join screen</p>
}));
vi.mock("../../src/components/game/LobbyBrowser", () => ({
  default: () => <p>Browser</p>
}));

const checkReply = (lobbyId) => ({
  ok: true,
  json: async () => ({ lobbyId, categories: [], currency: 0, powerups: {} })
});

function renderAt(path) {
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/play/*" element={<GameRoutes />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
}

beforeEach(() => {
  store.dispatch(clearLobby());
  store.dispatch(setUser({ username: "alice", verified: true, banned: false }));
});

describe("a lobby link while the player's lobby is being looked up", () => {
  it("shows the loader, not Lobby Not Found, until the answer arrives", async () => {
    let answer;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise((resolve) => (answer = resolve)))
    );

    renderAt("/play/abc123");

    expect(screen.getByText("Loading Lobby . . .")).toBeVisible();
    expect(screen.queryByText("Oops! Lobby Not Found")).not.toBeInTheDocument();

    await act(async () => answer(checkReply("abc123")));

    expect(screen.getByText("Lobby screen")).toBeInTheDocument();
  });

  it("shows Lobby Not Found once the player is in no lobby", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(checkReply(undefined)));

    await act(async () => {
      renderAt("/play/abc123");
    });

    expect(screen.getByText("Oops! Lobby Not Found")).toBeVisible();
  });
});
