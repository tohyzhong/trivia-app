import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import ModeSelect from "../../src/components/game/subcomponents/ModeSelect.tsx";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const submodes = [
  {
    name: "Co-op Classic",
    gameType: "coop-classic",
    description: "",
    image: "x.png"
  }
];

const renderModes = () =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/play"]}>
        <Routes>
          <Route
            path="/play"
            element={
              <ModeSelect
                mode="Multiplayer Mode"
                submodes={submodes}
                setActive={vi.fn()}
              />
            }
          />
          <Route path="/play/:lobbyId" element={<div>Lobby page</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

beforeEach(() => {
  global.fetch = vi.fn();
  store.dispatch({ type: "error/clearError" });
});

describe("Mode cards", () => {
  it("creates one lobby when a card is double clicked", async () => {
    let finish;
    global.fetch.mockReturnValue(
      new Promise((resolve) => {
        finish = () =>
          resolve({
            ok: true,
            json: async () => ({
              lobbyId: "new1",
              categories: [],
              currency: 0,
              powerups: {},
              status: "waiting"
            })
          });
      })
    );
    renderModes();

    const card = screen.getByText("Co-op Classic");
    fireEvent.click(card);
    fireEvent.click(card);
    finish();

    expect(await screen.findByText("Lobby page")).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("shows the server's reason when the lobby cannot be created", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ message: "You are already in a lobby." })
    });
    renderModes();

    fireEvent.click(screen.getByText("Co-op Classic"));

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe(
        "You are already in a lobby."
      )
    );
  });

  it("says the lobby could not be created when the reply has no body", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.reject(new SyntaxError("Unexpected end of JSON input"))
    });
    renderModes();

    fireEvent.click(screen.getByText("Co-op Classic"));

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe(
        "An error occured while creating the lobby"
      )
    );
  });

  it("accepts a new click after a failed attempt", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ message: "Server error" })
    });
    renderModes();
    const card = screen.getByText("Co-op Classic");

    fireEvent.click(card);
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe("Server error")
    );
    fireEvent.click(card);

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  });
});
