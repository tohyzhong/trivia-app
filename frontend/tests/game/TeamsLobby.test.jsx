import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setLobby } from "../../src/redux/lobbySlice.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import GameSettings from "../../src/components/game/gamelobby/GameSettings.tsx";
import GameUsers from "../../src/components/game/gamelobby/GameUsers.tsx";
import { WithDraft } from "./WithDraft";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const SETTINGS = {
  numQuestions: 5,
  timePerQuestion: 20,
  difficulty: 3,
  categories: ["Science"],
  name: "Friday",
  publicVisible: false
};

const signIn = (username) =>
  store.dispatch(setUser({ username, role: "user", verified: true }));

const renderSettings = (gameType, { host = "host1", saved = SETTINGS } = {}) =>
  render(
    <Provider store={store}>
      <WithDraft settings={saved}>
        {(draft) => (
          <GameSettings
            lobbyId="L1"
            host={host}
            gameType={gameType}
            gameSettings={saved}
            draft={draft}
          />
        )}
      </WithDraft>
    </Provider>
  );

const lobbyOf = (players, { teams = true, joinRequests = {} } = {}) => (
  <Provider store={store}>
    <MemoryRouter>
      <GameUsers
        lobbyId="L1"
        usernames={players}
        profilePictures={{}}
        joinRequests={joinRequests}
        gameType="versus-classic"
        draft={{ changes: [] }}
        handleLeave={vi.fn()}
        host="host1"
        teams={teams}
      />
    </MemoryRouter>
  </Provider>
);
const renderPlayers = (players, options) => render(lobbyOf(players, options));

const on = (team) => ({ ready: false, ...(team && { team }) });
const names = (list) =>
  within(screen.getByRole("list", { name: list }))
    .getAllByRole("listitem")
    .map((item) =>
      item
        .querySelector("h3")
        ?.getAttribute("aria-label")
        .replace(/ \(Host\)$/, "")
    );
const button = (name) => screen.getByRole("button", { name });
const teamsSwitch = () => screen.queryByRole("switch", { name: "Teams" });

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({}) }))
  );
  signIn("host1");
  store.dispatch(
    setLobby({ lobbyId: "L1", categories: ["Science"], powerups: {} })
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("The teams setting", () => {
  it("turns on for a versus lobby, says so in words and is saved", () => {
    renderSettings("versus-classic");
    expect(teamsSwitch()).not.toBeChecked();
    expect(screen.getByText("Off")).toBeInTheDocument();

    fireEvent.click(teamsSwitch());

    expect(screen.getByText("On")).toBeInTheDocument();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    fireEvent.click(button("Update Settings"));
    expect(JSON.parse(fetch.mock.calls[0][1].body).gameSettings).toEqual({
      ...SETTINGS,
      teams: true
    });
  });

  it("is saved as off when the host turns it off", () => {
    renderSettings("versus-classic", {
      saved: { ...SETTINGS, teams: true }
    });

    fireEvent.click(teamsSwitch());
    fireEvent.click(button("Update Settings"));

    // Left out, the server would keep the stored value.
    expect(JSON.parse(fetch.mock.calls[0][1].body).gameSettings.teams).toBe(
      false
    );
  });

  it("changes the winning rule the lobby's rules state", () => {
    renderSettings("versus-classic", {
      saved: { ...SETTINGS, teams: true }
    });

    fireEvent.click(button("Scoring rules"));

    expect(
      screen.getByText(
        "The team with the higher average score wins; a player who left still counts in it, and a member's win counts only if they scored and answered at least half of the questions",
        // The popup numbers its rules.
        { exact: false }
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/top half/)).not.toBeInTheDocument();
  });

  it.each(["solo-classic", "coop-classic"])(
    "is not offered to a %s lobby",
    (type) => {
      renderSettings(type);

      expect(teamsSwitch()).not.toBeInTheDocument();
    }
  );

  it("cannot be changed by a player who is not the host", () => {
    renderSettings("versus-classic", { host: "somebody" });

    expect(teamsSwitch()).toBeDisabled();
  });
});

describe("Choosing a team", () => {
  const PLAYERS = {
    host1: on("A"),
    guest2: on("B"),
    third3: on("A"),
    fourth4: on()
  };

  it("lists each team's players and those still to choose", () => {
    renderPlayers(PLAYERS, { joinRequests: { waiting5: {} } });

    expect(names("Team A")).toEqual(["host1", "third3"]);
    expect(names("Team B")).toEqual(["guest2"]);
    expect(names("Not chosen yet")).toEqual(["fourth4"]);
    expect(names("Waiting to join")).toEqual(["waiting5"]);
  });

  it("says each team's size in words a screen reader reads", () => {
    renderPlayers(PLAYERS);

    for (const name of ["Team A 2 players", "Team B 1 player"]) {
      expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    }
  });

  it("moves a player who switches team", () => {
    const view = renderPlayers(PLAYERS);

    view.rerender(lobbyOf({ ...PLAYERS, third3: on("B") }));

    expect(names("Team A")).toEqual(["host1"]);
    expect(names("Team B")).toEqual(["guest2", "third3"]);
  });

  it("lists everyone together once the host has turned teams off", () => {
    const view = renderPlayers(PLAYERS);

    view.rerender(lobbyOf(PLAYERS, { teams: false }));

    expect(screen.queryByRole("list", { name: /Team/ })).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(button("Start")).toBeEnabled();
  });

  it("marks the reader's team and asks to join the other one", () => {
    renderPlayers(PLAYERS);

    const mine = button("✓ Your team");
    expect(mine).toBeEnabled();
    expect(mine).toHaveAttribute("aria-pressed", "true");
    expect(button("Join Team B")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(mine);
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.click(button("Join Team B"));

    const [url, { method, body }] = fetch.mock.calls[0];
    expect(url).toBe("http://api.test/api/lobby/team/L1");
    expect(method).toBe("POST");
    expect(JSON.parse(body)).toEqual({ team: "B" });
  });

  it.each([
    [
      PLAYERS,
      "1 player has not chosen a team, and Team B needs 1 more player."
    ],
    [
      { host1: on(), guest2: on(), third3: on(), fourth4: on() },
      "4 players have not chosen a team, Team A needs 2 more players, and Team B needs 2 more players."
    ],
    [
      { host1: on("A"), guest2: on("A"), third3: on("A"), fourth4: on("B") },
      "Team B needs 1 more player."
    ],
    [
      {
        host1: on("A"),
        guest2: on("A"),
        third3: on("B"),
        fourth4: on("B"),
        five5: on()
      },
      "1 player has not chosen a team."
    ]
  ])("says why the match cannot start yet (%#)", (players, why) => {
    renderPlayers(players);

    expect(
      screen.getByText(`Can't start yet: ${why}`, { exact: false })
    ).toBeInTheDocument();
    expect(button("Start")).toBeDisabled();
    expect(button("Start")).toHaveAccessibleDescription(
      `Can't start yet: ${why}`
    );
  });

  it("lets the host start once both teams have two players", () => {
    renderPlayers({
      host1: on("A"),
      guest2: on("B"),
      third3: on("A"),
      fourth4: on("B")
    });

    expect(screen.queryByText(/Can't start yet/)).not.toBeInTheDocument();
    expect(button("Start")).toBeEnabled();
  });

  it("offers no teams in a lobby with teams off", () => {
    renderPlayers(PLAYERS, { teams: false });

    expect(screen.queryByRole("button", { name: /Team/ })).toBeNull();
    expect(screen.queryByText(/Can't start yet/)).toBeNull();
    expect(button("Start")).toBeEnabled();
  });
});
