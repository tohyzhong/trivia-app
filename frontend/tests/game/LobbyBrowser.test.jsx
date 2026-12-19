import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { LocationSpy } from "./locationSpy.tsx";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AllCommunityModule, ModuleRegistry } from "ag-grid-community";
import store from "../../src/redux/store.tsx";
import LobbyBrowser from "../../src/components/game/LobbyBrowser.tsx";

ModuleRegistry.registerModules([AllCommunityModule]);

vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));
vi.mock("../../src/components/game/subcomponents/CurrencyBar", () => ({
  default: () => null
}));

const lobby = (name) => ({
  lobbyId: `id-${name}`,
  host: "host1",
  players: { host1: {} },
  gameType: "coop-classic",
  gameSettings: { name, numQuestions: 5, timePerQuestion: 20, difficulty: "3" }
});

const reply = (status, body) => ({
  ok: status < 400,
  status,
  json: () => Promise.resolve(body)
});

let path;

const renderBrowser = () =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/play/lobbies"]}>
        <LobbyBrowser />
        <LocationSpy onLocation={({ pathname }) => (path = pathname)} />
      </MemoryRouter>
    </Provider>
  );

beforeEach(() => {
  global.fetch = vi.fn();
  store.dispatch({ type: "error/clearError" });
});

describe("Lobby browser", () => {
  it("shows a loader, not an empty list, until the lobbies arrive", async () => {
    global.fetch.mockResolvedValue(
      reply(200, { lobbies: [lobby("Friday quiz")] })
    );

    renderBrowser();

    expect(screen.getByText("Loading lobbies...")).toBeInTheDocument();
    expect(screen.queryByText("No Lobbies Found")).not.toBeInTheDocument();
    expect(await screen.findByText("Friday quiz")).toBeInTheDocument();
  });

  it("says there are no lobbies when the list is empty", async () => {
    global.fetch.mockResolvedValue(reply(200, { lobbies: [] }));

    renderBrowser();

    expect(await screen.findByText("No Lobbies Found")).toBeInTheDocument();
  });

  it("offers to host a game when there is no lobby to join", async () => {
    global.fetch.mockResolvedValue(reply(200, { lobbies: [] }));
    renderBrowser();

    const next = await screen.findByRole("link", { name: "Host a game" });
    expect(next).toHaveAttribute("href", "/play");
    fireEvent.click(next);

    expect(path).toBe("/play");
  });

  it("says the lobbies could not be loaded instead of claiming there are none", async () => {
    global.fetch.mockResolvedValue(reply(500, { message: "Server error" }));

    renderBrowser();

    expect(
      await screen.findByText("Could not load lobbies")
    ).toBeInTheDocument();
    expect(screen.queryByText("No Lobbies Found")).not.toBeInTheDocument();
    expect(store.getState().error.errorMessage).toBe("Server error");
  });

  it("loads the list again when Refresh is pressed", async () => {
    global.fetch
      .mockResolvedValueOnce(reply(200, { lobbies: [] }))
      .mockResolvedValueOnce(reply(200, { lobbies: [lobby("Late lobby")] }));
    renderBrowser();
    await screen.findByText("No Lobbies Found");

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

    expect(await screen.findByText("Late lobby")).toBeInTheDocument();
    expect(screen.queryByText("No Lobbies Found")).not.toBeInTheDocument();
  });

  it("opens the sound settings from the gear", async () => {
    global.fetch.mockResolvedValue(reply(200, { lobbies: [] }));
    renderBrowser();
    await screen.findByText("No Lobbies Found");

    fireEvent.click(screen.getByRole("button", { name: "Game settings" }));

    expect(screen.getByText("Overall Sound")).toBeInTheDocument();
  });

  it("recovers from a failure when Refresh is pressed", async () => {
    global.fetch
      .mockResolvedValueOnce(reply(500, { message: "Server error" }))
      .mockResolvedValueOnce(reply(200, { lobbies: [lobby("Back again")] }));
    renderBrowser();
    await screen.findByText("Could not load lobbies");

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

    expect(await screen.findByText("Back again")).toBeInTheDocument();
    expect(
      screen.queryByText("Could not load lobbies")
    ).not.toBeInTheDocument();
  });
});
