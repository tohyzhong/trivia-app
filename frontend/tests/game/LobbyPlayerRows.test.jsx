import "@testing-library/jest-dom";
import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import GameUsers from "../../src/components/game/gamelobby/GameUsers.tsx";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const PLAYERS = {
  host1: { ready: true, level: 65, prestige: 3, equipped: {} },
  guest2: { ready: false, level: 4, prestige: 0, equipped: {} }
};

const renderUsers = (
  loggedIn,
  gameType = "coop-classic",
  players = PLAYERS
) => {
  store.dispatch(setUser({ username: loggedIn, verified: true }));
  return render(
    <Provider store={store}>
      <GameUsers
        lobbyId="L1"
        usernames={players}
        profilePictures={{}}
        joinRequests={{ waiting3: { level: 12, prestige: 1, equipped: {} } }}
        gameType={gameType}
        draft={{ changes: [] }}
        handleLeave={vi.fn()}
        host="host1"
      />
    </Provider>
  );
};

const row = (username) =>
  within(
    screen
      .getByRole("heading", { name: new RegExp(`^${username}`) })
      .closest("li")
  );
const controls = (username) =>
  row(username)
    .queryAllByRole("button")
    .map((button) => button.textContent);
const shown = (errorMessage, success) =>
  waitFor(() =>
    expect(store.getState().error).toMatchObject({ errorMessage, success })
  );

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({}) }))
  );
  store.dispatch({ type: "error/clearError" });
});

afterEach(() => vi.unstubAllGlobals());

describe("The lobby's player rows", () => {
  it.each([
    ["host1", [], ["Kick"], ["Approve", "Reject"]],
    ["guest2", [], [], []]
  ])("offer %s the controls their role allows", (viewer, ...expected) => {
    renderUsers(viewer);

    expect(["host1", "guest2", "waiting3"].map(controls)).toEqual(expected);
  });

  it("mark the host and say who is ready", () => {
    renderUsers("guest2");

    expect(row("host1").getByText("host1 (Host)")).toBeInTheDocument();
    expect(row("host1").getByText("Ready")).toBeInTheDocument();
    expect(row("guest2").getByText("Not Ready")).toBeInTheDocument();
    expect(row("waiting3").queryByText(/ready/i)).not.toBeInTheDocument();
  });

  it.each([
    ["host1", "Lv 65", "prestige 3"],
    ["waiting3", "Lv 12", "prestige 1"]
  ])(
    "show the level of %s and the star on the picture",
    (name, level, star) => {
      renderUsers("guest2");

      expect(row(name).getByText(level)).toBeInTheDocument();
      expect(
        row(name).getByRole("img", { name: new RegExp(star) })
      ).toBeInTheDocument();
    }
  );

  it("put no star on a player without a prestige", () => {
    renderUsers("guest2");

    expect(row("guest2").getByText("Lv 4")).toBeInTheDocument();
    expect(
      row("guest2").queryByRole("img", { name: /prestige/ })
    ).not.toBeInTheDocument();
  });

  // The word, not the grey text alone, says that a request is waiting.
  it("say who is still waiting to be let in", () => {
    renderUsers("guest2");

    expect(row("waiting3").getByText("Pending")).toBeInTheDocument();
    expect(row("guest2").queryByText("Pending")).not.toBeInTheDocument();
  });

  it("open the report popup for another player, never for oneself", () => {
    renderUsers("host1");

    expect(row("host1").queryByTitle("Report User")).not.toBeInTheDocument();
    fireEvent.click(row("guest2").getByTitle("Report User"));

    expect(
      screen.getByRole("heading", { name: "Report User guest2" })
    ).toBeInTheDocument();
  });

  it("have no invite link in a solo lobby", () => {
    renderUsers("host1", "solo-classic");

    expect(
      screen.getByRole("heading", { name: "Players" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Copy link" })
    ).not.toBeInTheDocument();
  });

  it("approve a join request for this game type and say so", async () => {
    renderUsers("host1");

    fireEvent.click(screen.getByRole("button", { name: "Approve" }));

    await shown("User approved.", true);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      usernameToApprove: "waiting3",
      gameType: "coop-classic"
    });
  });

  it("say when the ready change fails", async () => {
    fetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ message: "Server error" })
    });
    renderUsers("guest2");

    fireEvent.click(screen.getByRole("button", { name: "Ready" }));

    await shown("Unable to change ready status", false);
  });
});

describe("what a player wears, in the lobby", () => {
  // The viewer is another member: what the host wears is what the lobby says, to everyone.
  it("shows the frame, the title and the aura on their row", () => {
    renderUsers("guest2", "coop-classic", {
      ...PLAYERS,
      host1: {
        ...PLAYERS.host1,
        equipped: {
          frame: "gigachad-gold",
          colour: "sigma-cyan",
          title: "main-character"
        }
      }
    });

    expect(
      row("host1").getByRole("img", {
        name: /^Gigachad Gold frame, Main Character title/
      })
    ).toBeInTheDocument();
    expect(row("host1").getByText("Main Character")).toBeInTheDocument();
    expect(
      row("host1").getByText("host1 (Host)").closest(".cosmetic-aura-name")
    ).not.toBeNull();
    expect(
      row("guest2").queryByRole("img", { name: /frame/ })
    ).not.toBeInTheDocument();
  });
});
