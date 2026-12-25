import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";
import store from "../../src/redux/store";
import LobbyHandler from "../../src/components/game/LobbyHandler";

export const result = (score, correct, bestStreak, coins, rounds = []) => ({
  score,
  accuracy: { correct, played: 10 },
  bestStreak,
  coins,
  rounds
});

const R = "right";
const W = "wrong";
// Seven right, two wrong and one unanswered.
const ALEX_ROUNDS = [R, R, W, R, R, R, "none", R, R, W];

// Not in finishing order: the server keys the results by name.
const lastMatch = {
  sam: result(780, 8, 3, 90),
  alex: result(780, 7, 4, 90, ALEX_ROUNDS),
  mia: result(610, 6, 2, 60),
  qaplayer5: result(840, 9, 5, 120)
};

export const everyone = (ready) =>
  Object.fromEntries(
    ["qaplayer5", "alex", "sam", "mia"].map((name) => [name, { ready }])
  );

const details = (over = {}) => ({
  status: "waiting",
  host: "qaplayer5",
  players: everyone(false),
  joinRequests: {},
  gameType: "versus-classic",
  gameSettings: {
    name: "qaplayer5's Lobby",
    numQuestions: 10,
    timePerQuestion: 30,
    difficulty: 3,
    categories: ["General"],
    publicVisible: true
  },
  gameState: { v: 5, currentQuestion: 0, playerStates: {}, lastMatch },
  chatMessages: [],
  ...over
});

export const calls = [];
// refused: a path answered with a refusal. held: a path answered once its promise settles.
export const server = {};

// beside: what the page shows next to the lobby, such as the navigation bar.
export async function openLobby(over, beside) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => {
      const path = new URL(url).pathname;
      const ok = path !== server.refused;
      if (path === server.held?.path) await server.held.answer;
      if (!path.startsWith("/api/lobby/connect/")) calls.push(path);
      const body = path.startsWith("/api/lobby/connect/")
        ? { lobbyDetails: details(over), serverNow: new Date() }
        : { message: ok ? "Done" : "Lobby is not ready." };
      return {
        ok,
        status: ok ? 200 : 409,
        json: async () => body,
        clone: () => ({ text: async () => JSON.stringify(body) })
      };
    })
  );
  await act(async () => {
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/play/abc123"]}>
          {beside}
          <Routes>
            <Route path="/play/:lobbyId" element={<LobbyHandler />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );
  });
}

export const press = (name) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

export const rows = (label) =>
  within(screen.getByRole("list", { name: label }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

// The first row holds the column headings.
export const standingRows = () =>
  within(screen.getByRole("table", { name: "Final standings" }))
    .getAllByRole("row")
    .slice(1);

// What a screen reader is given: the labels drawn only for the eye are left out.
export const spoken = (node) => {
  const copy = node.cloneNode(true);
  copy.querySelectorAll("[aria-hidden]").forEach((label) => label.remove());
  return copy.textContent;
};

export const figures = (row) =>
  [...row.querySelectorAll('[role="rowheader"], [role="cell"]')].map(spoken);

export const onResults = () =>
  screen.queryByRole("table", { name: "Final standings" }) !== null;
export const onLobby = () =>
  screen.queryByRole("heading", { name: /Lobby Settings/ }) !== null;
