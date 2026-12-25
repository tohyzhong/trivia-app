import "@testing-library/jest-dom";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { clearLobby, setLobby } from "../../src/redux/lobbySlice.tsx";
import { logout, setUser } from "../../src/redux/userSlice.tsx";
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

const LOBBY_ID = "9f7bf8ae-b09e-47bd-9524-544b92624a23";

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

    renderAt(`/play/${LOBBY_ID}`);

    expect(screen.getByText("Loading Lobby . . .")).toBeVisible();
    expect(screen.queryByText("Oops! Lobby Not Found")).not.toBeInTheDocument();

    await act(async () => answer(checkReply(LOBBY_ID)));

    expect(screen.getByText("Lobby screen")).toBeInTheDocument();
  });

  // Renders while the lookup is held back; the returned function answers it with a chat ban.
  const holdLookup = () => {
    let answer;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise((resolve) => (answer = resolve)))
    );
    renderAt("/play");
    return () =>
      act(async () =>
        answer({
          ok: true,
          json: async () => ({
            ...(await checkReply(LOBBY_ID).json()),
            chatBan: true
          })
        })
      );
  };

  it("keeps account changes that arrive while the lookup is running", async () => {
    const answerLookup = holdLookup();
    act(() => {
      store.dispatch(
        setUser({ username: "alice", verified: true, gameBan: true })
      );
    });

    await answerLookup();

    expect(store.getState().user).toMatchObject({
      gameBan: true,
      chatBan: true
    });
  });

  it("a player who logs out while the lookup runs stays signed out", async () => {
    const answerLookup = holdLookup();
    act(() => {
      store.dispatch(logout());
    });

    await answerLookup();

    expect(store.getState().user.isAuthenticated).toBeUndefined();
    expect(store.getState().user.username).toBeUndefined();
  });

  it("shows Lobby Not Found once the player is in no lobby", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(checkReply(undefined)));

    await act(async () => {
      renderAt(`/play/${LOBBY_ID}`);
    });

    expect(screen.getByText("Oops! Lobby Not Found")).toBeVisible();
  });

  it("opens a join link whose id has the server's format", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(checkReply(undefined)));

    await act(async () => {
      renderAt(`/play/join/${LOBBY_ID}`);
    });

    expect(screen.getByText("Join screen")).toBeInTheDocument();
  });

  it.each([
    ["a path that climbs out of the API route", "..%2F..%2Fauth%2Flogout"],
    ["a query", "abc%3Fx%3D1"],
    ["an id of the wrong shape", "abc123"],
    ["an upper-case id", LOBBY_ID.toUpperCase()]
  ])(
    "sends the player to /play, and calls no lobby route, for %s",
    async (_name, id) => {
      const fetchMock = vi.fn().mockResolvedValue(checkReply(LOBBY_ID));
      vi.stubGlobal("fetch", fetchMock);
      store.dispatch(
        setLobby({ lobbyId: LOBBY_ID, categories: [], powerups: {} })
      );

      await act(async () => {
        renderAt(`/play/${id}`);
      });
      await act(async () => {
        renderAt(`/play/join/${id}`);
      });

      expect(screen.queryByText("Lobby screen")).not.toBeInTheDocument();
      expect(screen.queryByText("Join screen")).not.toBeInTheDocument();
      expect(screen.getAllByText("Play home")).toHaveLength(2);
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );
});

describe("a refused lobby lookup", () => {
  it("says why before it sends the player to the settings page", async () => {
    store.dispatch({ type: "error/clearError" });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ message: "Verify your email to play." })
      })
    );

    await act(async () => {
      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={["/play"]}>
            <Routes>
              <Route path="/play/*" element={<GameRoutes />} />
              <Route path="/settings" element={<p>Settings page</p>} />
            </Routes>
          </MemoryRouter>
        </Provider>
      );
    });

    expect(screen.getByText("Settings page")).toBeInTheDocument();
    expect(store.getState().error).toMatchObject({
      errorMessage: "Verify your email to play.",
      success: false
    });
  });

  it("gives a plain reason when the refusal has none", async () => {
    store.dispatch({ type: "error/clearError" });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })
    );

    await act(async () => {
      renderAt("/play");
    });

    expect(store.getState().error.errorMessage).toBe(
      "Could not look up your lobby."
    );
  });
});

describe("a lobby lookup whose answer is not JSON", () => {
  it("still says why, and sends the player to the settings page", async () => {
    store.dispatch({ type: "error/clearError" });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError("Unexpected token <");
        }
      })
    );

    await act(async () => {
      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={["/play"]}>
            <Routes>
              <Route path="/play/*" element={<GameRoutes />} />
              <Route path="/settings" element={<p>Settings page</p>} />
            </Routes>
          </MemoryRouter>
        </Provider>
      );
    });

    expect(screen.getByText("Settings page")).toBeInTheDocument();
    expect(store.getState().error).toMatchObject({
      errorMessage: "Could not look up your lobby.",
      success: false
    });
  });

  it("says the server cannot be reached, and stays, when no answer comes", async () => {
    store.dispatch({ type: "error/clearError" });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))
    );

    await act(async () => {
      renderAt("/play");
    });

    expect(screen.getByText("Play home")).toBeInTheDocument();
    expect(store.getState().error.errorMessage).toBe(
      "Could not reach the server. Check your connection and try again."
    );
  });
});

describe("signing out on a lobby's page", () => {
  it("asks the server nothing about the lobby that was just left", async () => {
    const fetchSpy = vi.fn(async () => checkReply(LOBBY_ID));
    vi.stubGlobal("fetch", fetchSpy);
    store.dispatch(setLobby({ lobbyId: LOBBY_ID, powerups: {} }));
    renderAt(`/play/${LOBBY_ID}`);
    await screen.findByText("Lobby screen");

    // What signing out does, while the page is still on screen.
    await act(async () => {
      store.dispatch(logout());
      store.dispatch(clearLobby());
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
