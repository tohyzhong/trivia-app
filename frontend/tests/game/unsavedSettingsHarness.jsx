import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import { setLobby } from "../../src/redux/lobbySlice.tsx";
import LobbyHandler from "../../src/components/game/LobbyHandler.tsx";

// The test file that imports this one replaces the socket context, the sounds and the animations.

// jsdom has no modal dialogs. Like a browser, this one focuses the first control it holds.
export const stubDialog = () => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
    this.querySelector("button, [tabindex]")?.focus();
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
};

const CLASSIC = {
  name: "Friday quiz",
  numQuestions: 10,
  timePerQuestion: 30,
  difficulty: 3,
  categories: ["General", "Testing"],
  publicVisible: false
};
const KNOWLEDGE = {
  name: "Friday quiz",
  numQuestions: 10,
  timePerQuestion: 30,
  difficulty: 3,
  community: false,
  publicVisible: false
};
export const MODES = [
  "solo-classic",
  "coop-classic",
  "versus-classic",
  "solo-knowledge",
  "coop-knowledge",
  "versus-knowledge"
];

/** The requests the screen sends, apart from the one that loads the lobby. */
export const sent = () =>
  fetch.mock.calls
    .filter(([url]) => !url.includes("/connect/"))
    .map(([url, options]) => ({
      path: url.replace("http://api.test", ""),
      body: options.body && JSON.parse(options.body)
    }));
export const paths = () => sent().map(({ path }) => path);

export const reply = (ok, body = {}) => ({ ok, json: async () => body });

export async function openLobby({
  gameType = "coop-classic",
  host = "alice",
  save = () => reply(true),
  named
} = {}) {
  const stored = gameType.endsWith("classic") ? CLASSIC : KNOWLEDGE;
  const gameSettings = named ? { ...stored, name: named } : stored;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => {
      if (url.includes("/connect/")) {
        return reply(true, {
          serverNow: new Date(),
          lobbyDetails: {
            status: "waiting",
            players: { alice: { ready: true }, bob: { ready: true } },
            host,
            joinRequests: {},
            gameType,
            gameSettings,
            gameState: null,
            chatMessages: []
          }
        });
      }
      return url.includes("/updateSettings/") ? save() : reply(true);
    })
  );
  store.dispatch(setUser({ username: "alice", verified: true }));
  store.dispatch(
    setLobby({ categories: ["General", "Testing"], powerups: {} })
  );
  store.dispatch({ type: "error/clearError" });
  await act(async () => {
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/play/L1"]}>
          <Routes>
            <Route path="/play/:lobbyId" element={<LobbyHandler />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );
  });
  return gameSettings;
}

export const field = (label) => screen.getByLabelText(label);
export const type = (label, value) =>
  fireEvent.change(field(label), { target: { value } });
export const questions = () => field("Number of Questions:");
export const button = (name, scope = screen) =>
  scope.getByRole("button", { name });
export const press = async (name, scope = screen) => {
  // A real click focuses the button first.
  button(name, scope).focus();
  await act(async () => {
    fireEvent.click(button(name, scope));
  });
};
export const dialog = () => screen.getByRole("dialog");
export const noDialog = () =>
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
export const listed = () =>
  within(dialog())
    .getAllByRole("listitem")
    .map((item) => item.textContent);
export const unsaved = () => screen.queryByText("Unsaved changes");
