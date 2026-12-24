import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AllCommunityModule, ModuleRegistry } from "ag-grid-community";
import store from "../../src/redux/store.tsx";
import LobbyBrowser from "../../src/components/game/LobbyBrowser.tsx";
import { playClickSound } from "../../src/utils/soundManager";

ModuleRegistry.registerModules([AllCommunityModule]);

vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));
vi.mock("../../src/components/game/subcomponents/CurrencyBar", () => ({
  default: () => null
}));

const LOBBY = {
  lobbyId: "L9",
  host: "host1",
  players: { host1: {}, guest2: {} },
  gameType: "coop-classic",
  gameSettings: {
    name: "Friday quiz",
    numQuestions: 7,
    timePerQuestion: 20,
    difficulty: "3",
    categories: ["Science", "Sports"]
  }
};

const Joining = () => <div>Joining {useParams().lobbyId}</div>;

const renderBrowser = async () => {
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/play/lobbies"]}>
        <Routes>
          <Route path="/play/lobbies" element={<LobbyBrowser />} />
          <Route path="/play/join/:lobbyId" element={<Joining />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
  return screen.findByText("Friday quiz");
};

const texts = (role) =>
  screen.getAllByRole(role).map((element) => element.textContent.trim());

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ lobbies: [LOBBY] })
    }))
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("The public lobby grid", () => {
  it("lists each lobby under its columns, counting players and joining categories", async () => {
    await renderBrowser();

    expect(texts("columnheader")).toEqual([
      "Lobby Name",
      "Host",
      "Players",
      "Game Type",
      "Questions",
      "Time",
      "Difficulty",
      "Categories"
    ]);
    expect(texts("gridcell")).toEqual([
      "Friday quiz",
      "host1",
      "2",
      "coop-classic",
      "7",
      "20",
      "3",
      "Science, Sports"
    ]);
  });

  it("does not put a presentation role on the header viewport inside the grid", async () => {
    await renderBrowser();

    // axe flags role="presentation" as an unallowed child of role="grid"
    // (aria-required-children); the viewport must keep no such role.
    const viewport = document.querySelector(".ag-header-viewport");
    expect(viewport).not.toBeNull();
    expect(viewport.getAttribute("role")).toBeNull();
  });

  it("opens a lobby's join page from its name", async () => {
    const name = await renderBrowser();

    fireEvent.click(name);

    expect(screen.getByText("Joining L9")).toBeInTheDocument();
    expect(playClickSound).toHaveBeenCalledTimes(1);
  });

  it("clicks when Refresh is pressed", async () => {
    await renderBrowser();
    // Left unanswered, so the list does not change after the test has ended.
    fetch.mockReturnValue(new Promise(() => {}));

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

    expect(playClickSound).toHaveBeenCalledTimes(1);
  });
});
