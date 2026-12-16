import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import LobbyHandler from "../../src/components/game/LobbyHandler.tsx";
import { createFakeSocket } from "./fakeSocket";

let fakeSocket;
vi.mock("../../src/context/useSocket", () => ({
  useSocket: () => fakeSocket
}));
vi.mock("../../src/components/game/gamelobby/GameLobby", () => ({
  default: ({ handleLeave }) => (
    <button onClick={handleLeave}>Leave waiting lobby</button>
  )
}));
vi.mock("../../src/components/game/quiz/QuizDisplay", () => ({
  default: () => <p>Quiz screen</p>
}));

const details = (status) => ({
  status,
  host: "alice",
  players: { alice: {} },
  joinRequests: {},
  gameType: "solo-classic",
  gameSettings: { numQuestions: 3, timePerQuestion: 20 },
  gameState: status === "waiting" ? null : { currentQuestion: 1 },
  chatMessages: []
});

const renderLobby = async (reply) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => reply)
  );
  store.dispatch(setUser({ username: "alice", verified: true }));
  await act(async () => {
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/play/abc123"]}>
          <Routes>
            <Route path="/play/:lobbyId" element={<LobbyHandler />} />
            <Route path="/play" element={<p>Play home</p>} />
            <Route path="/" element={<p>Home</p>} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );
  });
};
const connected = (status) => ({
  ok: true,
  json: async () => ({
    lobbyDetails: details(status),
    serverNow: new Date()
  })
});

beforeEach(() => {
  fakeSocket = createFakeSocket();
  store.dispatch({ type: "error/clearError" });
});

describe("leaving the lobby screen", () => {
  it("says the player left", async () => {
    await renderLobby(connected("waiting"));

    await act(async () =>
      fireEvent.click(screen.getByText("Leave waiting lobby"))
    );

    expect(screen.getByText("Play home")).toBeInTheDocument();
    expect(store.getState().error).toMatchObject({
      errorMessage: "You left the lobby.",
      success: true
    });
  });

  it("goes home with the server's reason when the lobby cannot be joined", async () => {
    await renderLobby({
      ok: false,
      status: 404,
      json: async () => ({ message: "Lobby not found." })
    });

    expect(screen.getByText("Home")).toBeInTheDocument();
    expect(store.getState().error).toMatchObject({
      errorMessage: "Lobby not found.",
      success: false
    });
  });
});

describe("a lobby deleted while the player is in it", () => {
  it.each([
    ["waiting", "Leave waiting lobby"],
    ["in-progress", "Quiz screen"]
  ])("sends a %s lobby's player away with a message", async (status, text) => {
    await renderLobby(connected(status));
    expect(screen.getByText(text)).toBeInTheDocument();

    await act(async () => fakeSocket.fire("lobbyDeleted", "abc123"));

    expect(screen.getByText("Play home")).toBeInTheDocument();
    expect(store.getState().error).toMatchObject({
      errorMessage: "This lobby was closed because it was idle.",
      success: false
    });
  });

  it("ignores the deletion of another lobby", async () => {
    await renderLobby(connected("in-progress"));

    await act(async () => fakeSocket.fire("lobbyDeleted", "other999"));

    expect(screen.getByText("Quiz screen")).toBeInTheDocument();
    expect(store.getState().error.errorMessage).toBeNull();
  });
});
