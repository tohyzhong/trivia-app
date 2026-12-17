import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { clearLobby } from "../../src/redux/lobbySlice.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import GameRoutes from "../../src/components/game/GameRoutes.tsx";
import { LocationSpy } from "./locationSpy";

vi.mock("../../src/utils/soundManager", () => ({
  playClickSound: vi.fn(),
  switchBackgroundMusic: vi.fn()
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));

const LOBBY_ID = "9f7bf8ae-b09e-47bd-9524-544b92624a23";

const reply = (body, status = 200) => ({
  ok: status < 300,
  status,
  json: async () => body
});

let requests;
let path;

/** A server that knows no lobby for the player and answers a code lookup with `lookup`. */
const serve = (lookup) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, options) => {
      const { pathname } = new URL(url);
      requests.push(`${options?.method ?? "GET"} ${pathname}`);
      if (pathname === "/api/lobby/check") return reply({ lobbyId: null });
      if (pathname.startsWith("/api/lobby/code/")) return lookup();
      return reply({ message: "Join request sent." });
    })
  );

const openPlayPage = () =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/play"]}>
        <LocationSpy onLocation={(location) => (path = location.pathname)} />
        <Routes>
          <Route path="/play/*" element={<GameRoutes />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

const codeBox = () => screen.getByRole("textbox", { name: "Join with code" });
const typeAndJoin = (value) => {
  fireEvent.change(codeBox(), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Join" }));
};
const lookups = () => requests.filter((r) => r.includes("/api/lobby/code/"));

beforeEach(() => {
  requests = [];
  store.dispatch(clearLobby());
  store.dispatch({ type: "error/clearError" });
  store.dispatch(setUser({ username: "alice", verified: true, banned: false }));
});

describe("Join with code on the play page", () => {
  it("looks the code up, then asks to join the lobby it names", async () => {
    serve(() => reply({ lobbyId: LOBBY_ID }));
    openPlayPage();

    typeAndJoin("k7m 4qx");

    await waitFor(() =>
      expect(requests).toContain(`POST /api/lobby/requestjoin/${LOBBY_ID}`)
    );
    expect(lookups()).toEqual(["GET /api/lobby/code/K7M4QX"]);
    expect(path).toBe(`/play/join/${LOBBY_ID}`);
  });

  it("stays on the page and gives the server's reason when the code is refused", async () => {
    serve(() => reply({ message: "No valid lobby found." }, 404));
    openPlayPage();

    typeAndJoin("K7M4QX");

    await waitFor(() =>
      expect(store.getState().error).toMatchObject({
        errorMessage: "No valid lobby found.",
        success: false
      })
    );
    expect(path).toBe("/play");
    expect(codeBox()).toHaveValue("K7M4QX");
  });

  it("keeps the first six characters of a longer code", () => {
    serve(() => reply({ lobbyId: LOBBY_ID }));
    openPlayPage();

    typeAndJoin("K7M4QXZ9");

    expect(codeBox()).toHaveValue("K7M4QX");
  });

  it("drops the characters a room code never contains", () => {
    serve(() => reply({ lobbyId: LOBBY_ID }));
    openPlayPage();

    typeAndJoin("K0O1IL7M4QX");

    expect(codeBox()).toHaveValue("K7M4QX");
  });

  it("sends nothing for a code that is too short", () => {
    serve(() => reply({ lobbyId: LOBBY_ID }));
    openPlayPage();

    typeAndJoin("K7M4");

    expect(lookups()).toEqual([]);
  });

  it("sends one lookup when the form is submitted twice", async () => {
    serve(() => new Promise(() => {}));
    openPlayPage();

    typeAndJoin("K7M4QX");
    fireEvent.submit(codeBox().closest("form"));

    await waitFor(() => expect(lookups()).toHaveLength(1));
  });
});
