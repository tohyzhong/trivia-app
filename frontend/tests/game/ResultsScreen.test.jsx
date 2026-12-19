import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within
} from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import store from "../../src/redux/store";
import LobbyHandler from "../../src/components/game/LobbyHandler";
import { createFakeSocket } from "./fakeSocket";
import { resetStore } from "./lobbySessionHarness";
import { stubPhone } from "../utils/phone";

const socket = createFakeSocket();
vi.mock("../../src/context/useSocket", () => ({ useSocket: () => socket }));
vi.mock("../../src/utils/soundManager", () => ({
  playClickSound: vi.fn(),
  switchBackgroundMusic: vi.fn()
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));

const result = (score, correct, bestStreak, coins, rounds = []) => ({
  score,
  accuracy: { correct, played: 10 },
  bestStreak,
  coins,
  rounds
});

const R = "right";
const W = "wrong";
// Seven right, two wrong and one unanswered.
const ALEX_ROUNDS = [R, R, W, R, R, R, "none", R, R, W];

// Not in finishing order: the server keys the results by name.
const lastMatch = {
  sam: result(780, 8, 3, 90),
  alex: result(780, 7, 4, 90, ALEX_ROUNDS),
  mia: result(610, 6, 2, 60),
  qaplayer5: result(840, 9, 5, 120)
};

const everyone = (ready) =>
  Object.fromEntries(
    ["qaplayer5", "alex", "sam", "mia"].map((name) => [name, { ready }])
  );

const details = (over = {}) => ({
  status: "waiting",
  host: "qaplayer5",
  players: everyone(false),
  joinRequests: {},
  gameType: "versus-classic",
  gameSettings: {
    name: "qaplayer5's Lobby",
    numQuestions: 10,
    timePerQuestion: 30,
    difficulty: 3,
    categories: ["General"],
    publicVisible: true
  },
  gameState: { v: 5, currentQuestion: 0, playerStates: {}, lastMatch },
  chatMessages: [],
  ...over
});

const calls = [];
let refused;
// A request to this path is answered only once the promise settles.
let held;

async function openLobby(over) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => {
      const path = new URL(url).pathname;
      const ok = path !== refused;
      if (path === held?.path) await held.answer;
      if (!path.startsWith("/api/lobby/connect/")) calls.push(path);
      const body = path.startsWith("/api/lobby/connect/")
        ? { lobbyDetails: details(over), serverNow: new Date() }
        : { message: ok ? "Done" : "Lobby is not ready." };
      return {
        ok,
        status: ok ? 200 : 409,
        json: async () => body,
        clone: () => ({ text: async () => JSON.stringify(body) })
      };
    })
  );
  await act(async () => {
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/play/abc123"]}>
          <Routes>
            <Route path="/play/:lobbyId" element={<LobbyHandler />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );
  });
}

const press = (name) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

const rows = (label) =>
  within(screen.getByRole("list", { name: label }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

// The first row holds the column headings.
const standingRows = () =>
  within(screen.getByRole("table", { name: "Final standings" }))
    .getAllByRole("row")
    .slice(1);

// What a screen reader is given: the labels drawn only for the eye are left out.
const spoken = (node) => {
  const copy = node.cloneNode(true);
  copy.querySelectorAll("[aria-hidden]").forEach((label) => label.remove());
  return copy.textContent;
};

const figures = (row) =>
  [...row.querySelectorAll('[role="rowheader"], [role="cell"]')].map(spoken);

const onResults = () =>
  screen.queryByRole("table", { name: "Final standings" }) !== null;
const onLobby = () =>
  screen.queryByRole("heading", { name: /Lobby Settings/ }) !== null;

const stubClipboard = (writeText) =>
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText }
  });

beforeEach(() => {
  calls.length = 0;
  refused = undefined;
  held = undefined;
  sessionStorage.clear();
  resetStore("alex");
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("end-of-match results", () => {
  it("puts the top three places on the podium, a tie sharing its place", async () => {
    await openLobby();

    // Second on the left, first in the middle.
    expect(rows("Podium")).toEqual([
      "sam7802nd",
      "qaplayer58401st",
      "alex7802nd"
    ]);
  });

  it("reads the standings as a table, each value under its column", async () => {
    await openLobby();

    const table = screen.getByRole("table", { name: "Final standings" });
    expect(within(table).getAllByRole("columnheader").map(spoken)).toEqual([
      "Place",
      "Player",
      "Score",
      "Accuracy",
      "Best streak",
      "Coins"
    ]);
    expect(within(table).getAllByRole("rowheader").map(spoken)).toEqual([
      "qaplayer5",
      "sam",
      "alex",
      "mia"
    ]);
    expect(standingRows().map(figures)).toEqual([
      ["1", "qaplayer5", "840", "90%", "5", "+120"],
      ["2", "sam", "780", "80%", "3", "+90"],
      ["2", "alex", "780", "70%", "4", "+90"],
      ["4", "mia", "610", "60%", "2", "+60"]
    ]);
  });

  it("copies a card of the reader's own rounds, without any answer", async () => {
    const writeText = vi.fn(async () => {});
    stubClipboard(writeText);
    await openLobby();

    await press("Share");

    const card = "The Rizz Quiz - Versus - 7/10 - 🟩🟩🟥🟩🟩🟩⬜🟩🟩🟥";
    expect(writeText).toHaveBeenCalledWith(card);
    const dialog = screen.getByRole("dialog", { name: "Copied" });
    expect(dialog).toHaveTextContent(card);
    await press("Done");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("still shows the card to copy by hand when the browser refuses", async () => {
    stubClipboard(vi.fn().mockRejectedValue(new Error("denied")));
    await openLobby();

    await press("Share");

    expect(
      screen.getByRole("dialog", { name: "Could not copy" })
    ).toHaveTextContent("The Rizz Quiz - Versus - 7/10");
  });

  it("goes back to the lobby without a request, and shows the next match's results", async () => {
    await openLobby();

    await press("Back to lobby");

    expect(onLobby()).toBe(true);
    expect(onResults()).toBe(false);
    expect(calls).toEqual([]);

    await act(async () =>
      socket.fire("updateStatus", { status: "in-progress" })
    );
    await act(async () => socket.fire("updateStatus", { status: "waiting" }));

    expect(onResults()).toBe(true);
  });

  it("readies the player for another match and returns them to the lobby", async () => {
    await openLobby();

    await press("Play again");

    expect(calls).toEqual(["/api/lobby/ready/abc123"]);
    expect(onLobby()).toBe(true);
  });

  it("does not take a ready player's mark away", async () => {
    await openLobby({ players: everyone(true) });

    await press("Play again");

    expect(calls).toEqual([]);
    expect(onLobby()).toBe(true);
  });

  it("readies and starts a solo match at once", async () => {
    await openLobby({ gameType: "solo-classic" });

    await press("Play again");

    expect(calls).toEqual([
      "/api/lobby/ready/abc123",
      "/api/lobby/startlobby/abc123"
    ]);
  });

  it("stays on the results and says why when playing again is refused", async () => {
    refused = "/api/lobby/startlobby/abc123";
    await openLobby({ gameType: "solo-classic" });

    await press("Play again");

    expect(onResults()).toBe(true);
    expect(store.getState().error.errorMessage).toBe("Lobby is not ready.");
  });

  it("lets a player leave the lobby from the results on a phone", async () => {
    stubPhone();
    await openLobby();

    await press("Leave");

    expect(calls).toEqual(["/api/lobby/leave/abc123"]);
  });

  // The short label keeps one player's figures on one line of a phone.
  it("calls the best streak just 'Streak' on a phone", async () => {
    stubPhone();
    await openLobby();

    expect(standingRows()[0].textContent).toMatch(
      /Accuracy 90%Streak 5\+120 coins/
    );
  });

  it("shows no accuracy, not NaN, for a player who played no question", async () => {
    await openLobby({
      gameState: {
        v: 5,
        currentQuestion: 0,
        playerStates: {},
        lastMatch: {
          alex: { ...result(0, 0, 0, 0), accuracy: { correct: 0, played: 0 } }
        }
      }
    });

    expect(figures(standingRows()[0])[3]).toBe("0%");
  });

  it("names a mode it does not know by the value the server sent", async () => {
    const writeText = vi.fn(async () => {});
    stubClipboard(writeText);
    await openLobby({ gameType: "duel-classic" });

    expect(
      screen.getByRole("heading", { name: "Results · duel" })
    ).toBeInTheDocument();
    await press("Share");
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("The Rizz Quiz - duel - 7/10 - ")
    );
  });

  it("shows the lobby to a player who was not in the match", async () => {
    resetStore("newcomer");
    await openLobby();

    expect(onLobby()).toBe(true);
    expect(onResults()).toBe(false);
  });
});

describe("results a player has closed", () => {
  it("keeps the results closed when the screen is loaded again", async () => {
    await openLobby();
    await press("Back to lobby");

    cleanup();
    await openLobby();

    expect(onLobby()).toBe(true);
    expect(onResults()).toBe(false);
  });

  it("shows another match's results after the earlier ones were closed", async () => {
    await openLobby();
    await press("Back to lobby");

    cleanup();
    await openLobby({
      gameState: {
        v: 9,
        currentQuestion: 0,
        playerStates: {},
        lastMatch: { alex: result(500, 5, 2, 50) }
      }
    });

    expect(onResults()).toBe(true);
  });

  it("shows a solo replay's results when the match began before the start was answered", async () => {
    let answerStart;
    held = {
      path: "/api/lobby/startlobby/abc123",
      answer: new Promise((resolve) => (answerStart = resolve))
    };
    await openLobby({ gameType: "solo-classic" });

    await press("Play again");
    await act(async () =>
      socket.fire("updateStatus", { status: "in-progress" })
    );
    await act(async () => answerStart());
    // the replay ended just as the last match did
    await act(async () => socket.fire("updateStatus", { status: "waiting" }));

    expect(onResults()).toBe(true);
  });
});
