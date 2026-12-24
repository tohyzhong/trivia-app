import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import MatchHistory from "../../src/components/profilepage/MatchHistory.tsx";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { clearError } from "../../src/redux/errorSlice";

process.env.TZ = "UTC";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const reply = (status, body) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
    clone: () => ({ text: () => Promise.resolve(JSON.stringify(body)) })
  });

const renderHistory = (username) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[`/profile/${username}/matchhistory`]}>
        <Routes>
          <Route
            path="/profile/:username/matchhistory"
            element={<MatchHistory />}
          />
          <Route path="/play" element={<p>Play page</p>} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

const coopMatch = {
  type: "coop-classic",
  state: "won",
  totalPlayed: 2,
  correctNumber: 1,
  date: "2025-07-19T16:36:35.000Z",
  difficulty: 3,
  categoryStats: {},
  answerHistory: {},
  playerScoreSummary: { me: { correct: 1, score: 10 } },
  color: "first",
  teamScore: 10,
  // Each entry is the team's result and the vote detail behind it.
  teamAnswerHistory: { 1: ["correct", { me: 1 }], 2: ["wrong", { me: 2 }] }
};

beforeEach(() => {
  store.dispatch(clearError());
  store.dispatch(setUser({ username: "me", role: "user" }));
});

describe("MatchHistory states", () => {
  it("tells the owner they have not played yet", async () => {
    global.fetch = vi.fn(() => reply(200, { matchHistory: [] }));
    renderHistory("me");

    expect(
      await screen.findByText("You have not played any matches yet.")
    ).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("leads from an empty history to the play page", async () => {
    global.fetch = vi.fn(() => reply(200, { matchHistory: [] }));
    renderHistory("me");

    const next = await screen.findByRole("link", { name: "Play now" });
    expect(next).toHaveAttribute("href", "/play");
    fireEvent.click(next);

    expect(screen.getByText("Play page")).toBeInTheDocument();
  });

  it("names the other player when their history is empty", async () => {
    global.fetch = vi.fn(() => reply(200, { matchHistory: [] }));
    renderHistory("someone");

    expect(
      await screen.findByText("someone has not played any matches yet.")
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Play now" })
    ).not.toBeInTheDocument();
  });

  it("says the history could not be loaded, not that it is empty, when the request fails", async () => {
    global.fetch = vi.fn(() => reply(500, { message: "Server error" }));
    renderHistory("me");

    expect(
      await screen.findByText("Could not load the match history.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/not played any/)).not.toBeInTheDocument();
  });

  it("says nothing when the request fails after the player has left the page", async () => {
    let fail;
    global.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          fail = () => resolve(reply(500, { message: "Server error" }));
        })
    );
    const { unmount } = renderHistory("me");

    unmount();
    await act(async () => fail());

    expect(store.getState().error.errorMessage).toBeNull();
  });

  it("shows only the team result in a co-op answer tooltip", async () => {
    global.fetch = vi.fn(() => reply(200, { matchHistory: [coopMatch] }));
    renderHistory("me");

    fireEvent.click(await screen.findByText("See Details →"));

    expect(screen.getByTitle("Q1: correct")).toBeInTheDocument();
    expect(screen.getByTitle("Q2: wrong")).toBeInTheDocument();
  });

  it.each([
    ["solo-classic", "Solo Classic"],
    ["solo-knowledge", "Solo Knowledge"],
    ["coop-classic", "Co-op Classic"],
    ["coop-knowledge", "Co-op Knowledge"],
    ["versus-classic", "Versus Classic"],
    ["versus-knowledge", "Versus Knowledge"],
    ["duo-classic", "duo-classic"],
    ["", ""],
    [undefined, ""]
  ])("shows a %s mode as %s, not its internal id", async (type, expected) => {
    global.fetch = vi.fn(() =>
      reply(200, { matchHistory: [{ ...coopMatch, type }] })
    );
    renderHistory("me");

    await screen.findByText(/Sat, 19 Jul 2025, 4:36 PM/);
    if (expected) {
      expect(
        screen.getByText(new RegExp(`Mode: ${expected}`))
      ).toBeInTheDocument();
    } else {
      expect(screen.queryByText(/Mode: \S/)).not.toBeInTheDocument();
    }
  });

  it("says the history is loading until the reply arrives", () => {
    global.fetch = vi.fn(() => new Promise(() => {}));
    renderHistory("me");

    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading match history..."
    );
  });

  it("opens and closes an entry from the keyboard", async () => {
    global.fetch = vi.fn(() => reply(200, { matchHistory: [coopMatch] }));
    renderHistory("me");
    const row = await screen.findByRole("button", { expanded: false });

    fireEvent.keyDown(row, { key: "Enter" });
    expect(screen.getByRole("button", { expanded: true })).toBe(row);
    expect(screen.getByTitle("Q1: correct")).toBeInTheDocument();

    fireEvent.keyDown(row, { key: " " });
    expect(screen.queryByTitle("Q1: correct")).not.toBeInTheDocument();
  });

  it("treats the owner's name as the same whatever its case", async () => {
    store.dispatch(setUser({ username: "Me", role: "user" }));
    global.fetch = vi.fn(() => reply(200, { matchHistory: [] }));
    renderHistory("me");

    expect(
      await screen.findByText("You have not played any matches yet.")
    ).toBeInTheDocument();
  });
});
