import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSocket } from "./fakeSocket";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import { setLobby } from "../../src/redux/lobbySlice.tsx";
import LobbyHandler from "../../src/components/game/LobbyHandler.tsx";

const fakeSocket = createFakeSocket();

vi.mock("../../src/context/useSocket", () => ({
  useSocket: () => fakeSocket
}));
vi.mock("../../src/utils/soundManager", () => ({
  playClickSound: vi.fn(),
  switchBackgroundMusic: vi.fn()
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));

const lobbyDetails = {
  status: "waiting",
  host: "alice",
  players: { alice: {} },
  joinRequests: {},
  gameType: "coop-classic",
  gameSettings: {
    name: "alice's Lobby",
    numQuestions: 10,
    timePerQuestion: 30,
    difficulty: 3,
    categories: ["General"],
    publicVisible: true
  },
  gameState: null,
  chatMessages: []
};

const writeText = vi.fn();

/** Opens the lobby screen as its host, with what the connect reply carries. */
async function openLobby(details) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        lobbyDetails: { ...lobbyDetails, ...details },
        serverNow: new Date()
      })
    }))
  );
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

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true
  });
  store.dispatch({ type: "error/clearError" });
  store.dispatch(setUser({ username: "alice", role: "user" }));
  store.dispatch(setLobby({ categories: ["General"], powerups: {} }));
});

describe("Room code in the lobby", () => {
  it("shows the lobby's code and copies it", async () => {
    await openLobby({ code: "K7M4QX" });

    expect(screen.getByText("K7M4QX")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    });

    expect(writeText).toHaveBeenCalledWith("K7M4QX");
    expect(store.getState().error).toMatchObject({
      errorMessage: "Room code copied!",
      success: true
    });
  });

  it("lets a screen reader read the code one character at a time", async () => {
    await openLobby({ code: "K7M4QX" });

    expect(screen.getByLabelText("K 7 M 4 Q X")).toHaveTextContent("K7M4QX");
  });

  it("says so when the browser refuses the copy", async () => {
    await openLobby({ code: "K7M4QX" });
    writeText.mockRejectedValue(new Error("denied"));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    });

    expect(store.getState().error).toMatchObject({
      errorMessage: "Could not copy the room code.",
      success: false
    });
  });

  it("keeps only the invite link for a lobby without a code", async () => {
    await openLobby({});

    expect(screen.queryByText("Join code")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Copy code" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Copy link" })
    ).toBeInTheDocument();
  });

  it("offers neither in a solo lobby", async () => {
    await openLobby({ code: "K7M4QX", gameType: "solo-classic" });

    expect(screen.queryByText("K7M4QX")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Copy link" })
    ).not.toBeInTheDocument();
  });
});
