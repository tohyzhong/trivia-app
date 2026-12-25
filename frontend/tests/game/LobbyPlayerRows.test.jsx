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

const renderUsers = (loggedIn, gameType = "coop-classic") => {
  store.dispatch(setUser({ username: loggedIn, verified: true }));
  return render(
    <Provider store={store}>
      <GameUsers
        lobbyId="L1"
        usernames={{ host1: { ready: true }, guest2: { ready: false } }}
        profilePictures={{}}
        joinRequests={{ waiting3: {} }}
        gameType={gameType}
        draft={{ changes: [] }}
        handleLeave={vi.fn()}
        host="host1"
      />
    </Provider>
  );
};

const row = (username) =>
  within(screen.getByAltText(`${username}'s Profile Picture`).closest("li"));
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
