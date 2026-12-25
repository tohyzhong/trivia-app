// The server as the session routes answer it, and the app opened at an address, for the guest tests.
// A test file mocks the socket and the pages it does not need before these are used.
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, vi } from "vitest";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import RouterProbe from "./RouterProbe";
import App from "../../src/App.tsx";
import store from "../../src/redux/store";
import { logout, setGuest } from "../../src/redux/userSlice";
import { clearLobby } from "../../src/redux/lobbySlice";
import { clearError } from "../../src/redux/errorSlice";

export const NAME = "Guest-ABCD2345";
export const LOBBY = "1c9e4a52-5d0b-4f3a-9a57-2b8f6d0e1c44";
export const BANNER = "Playing as guest - sign up to keep your scores";

export const ACCOUNT = {
  username: "player1",
  email: "player1@example.test",
  verified: true,
  chatBan: false,
  gameBan: false,
  role: "user"
};

// No cookie, a guest's, or an account's; reset() empties it between tests.
export const server = {};
const reply = (body, status = 200) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: async () => body
  });
export const fakeFetch = vi.fn((url) => {
  const path = new URL(url).pathname;
  if (path === "/api/auth/logout") {
    server.guest = undefined;
    server.account = undefined;
    return reply({ message: "Logged out successfully" });
  }
  if (path === "/api/auth/register") return reply({});
  if (path === "/api/auth/guest") {
    if (server.account)
      return reply({ message: "You are already signed in." }, 409);
    if (server.refusal) return reply({ message: server.refusal }, 429);
    server.guest = NAME;
    return reply({ username: NAME, guest: true });
  }
  if (path === "/api/auth/login") {
    server.account = ACCOUNT;
    return reply(ACCOUNT);
  }
  if (path === "/api/auth/me") {
    if (server.account) return reply({ guest: false, ...server.account });
    return reply(
      server.guest
        ? {
            username: server.guest,
            guest: true,
            verified: true,
            role: "guest",
            email: null
          }
        : { guest: true }
    );
  }
  return reply({ message: `unexpected ${path}` }, 500);
});

export const sessionsStarted = () =>
  fakeFetch.mock.calls.filter(([url]) => url.endsWith("/api/auth/guest"))
    .length;

let go;
/** Moves to `path` inside the running app, as a link would. */
export const move = (path) => go(path);
export const open = (path) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/*"
            element={
              <>
                <App />
                <RouterProbe onNavigate={(navigate) => (go = navigate)} />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

export const asGuest = () => {
  server.guest = NAME;
  store.dispatch(setGuest(NAME));
};

export const at = (path) =>
  waitFor(() => expect(screen.getByTestId("location").textContent).toBe(path));

export const press = async (name) =>
  fireEvent.click(await screen.findByRole("button", { name }));

export const fill = (placeholder, value) =>
  fireEvent.change(screen.getByPlaceholderText(placeholder), {
    target: { value }
  });

export const reset = () => {
  for (const key of Object.keys(server)) delete server[key];
  fakeFetch.mockClear();
  store.dispatch(logout());
  store.dispatch(clearLobby());
  store.dispatch(clearError());
  vi.stubGlobal("fetch", fakeFetch);
};
