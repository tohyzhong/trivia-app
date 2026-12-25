import React from "react";
import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import store from "../../src/redux/store";
import NavigationBar from "../../src/components/navigationbar/NavigationBar";
import { createFakeSocket } from "./fakeSocket";
import { resetStore } from "./lobbySessionHarness";
import { stubPhone } from "../utils/phone";
import {
  calls,
  everyone,
  figures,
  onLobby,
  onResults,
  openLobby,
  press,
  result,
  rows,
  server,
  standingRows,
  spoken
} from "./resultsHarness";

const socket = createFakeSocket();
vi.mock("../../src/context/useSocket", () => ({ useSocket: () => socket }));
vi.mock("../../src/utils/soundManager", () => ({
  playClickSound: vi.fn(),
  switchBackgroundMusic: vi.fn()
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));

const stubClipboard = (writeText) =>
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText }
  });

beforeEach(() => {
  calls.length = 0;
  server.refused = undefined;
  server.held = undefined;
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
    server.refused = "/api/lobby/startlobby/abc123";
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

  // The question's controls are gone, so without this Tab would go on from where they were and
  // reach the menu last.
  it("starts the tab order at the top bar on a phone", async () => {
    stubPhone();

    await openLobby(undefined, <NavigationBar />);

    expect(screen.getByRole("navigation")).toHaveFocus();
  });

  // The short label keeps one player's figures on one line of a phone.
  it("draws the short label 'Streak' beside the best streak", async () => {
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

describe("a tie of three for first", () => {
  it("shares first place, fills the podium in the server's order and skips to fourth", async () => {
    const level = result(900, 9, 5, 120);
    await openLobby({
      gameState: {
        v: 5,
        currentQuestion: 0,
        playerStates: {},
        lastMatch: {
          sam: level,
          alex: level,
          mia: result(610, 6, 2, 60),
          qaplayer5: level
        }
      }
    });

    // The first of the level players stands in the middle, as a lone winner would.
    expect(rows("Podium")).toEqual([
      "alex9001st",
      "sam9001st",
      "qaplayer59001st"
    ]);
    expect(standingRows().map((row) => figures(row).slice(0, 2))).toEqual([
      ["1", "sam"],
      ["1", "alex"],
      ["1", "qaplayer5"],
      ["4", "mia"]
    ]);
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
    server.held = {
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

describe("what a player wore, on the results", () => {
  it("shows the frame, the title and the aura on their line", async () => {
    await openLobby({
      players: {
        ...everyone(false),
        alex: {
          ready: false,
          equipped: {
            frame: "gigachad-gold",
            colour: "sigma-cyan",
            title: "main-character"
          }
        }
      }
    });

    const table = within(
      await screen.findByRole("table", { name: "Final standings" })
    );
    const line = within(table.getByText("alex").closest("[role=row]"));

    expect(
      line.getByRole("img", {
        name: "Gigachad Gold frame, Main Character title"
      })
    ).toBeInTheDocument();
    expect(line.getByText("Main Character")).toBeInTheDocument();
    // One cell, so the aura can surround the picture as it does in the lobby.
    const cell = line.getByRole("rowheader", { name: "alex" });
    expect(
      cell.querySelector(
        ".cosmetic-aura [data-around] ~ *, .cosmetic-aura .cosmetic-avatar"
      )
    ).not.toBeNull();
    // A row holds cells alone: whatever says something in it says it from inside one.
    for (const picture of line.getAllByRole("img"))
      expect(picture.closest("[role=cell], [role=rowheader]")).not.toBeNull();
  });
});
