import React from "react";
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import store from "../../src/redux/store";
import { setGuest } from "../../src/redux/userSlice";
import NavigationBar from "../../src/components/navigationbar/NavigationBar";
import { createFakeSocket } from "./fakeSocket";
import { resetStore } from "./lobbySessionHarness";
import { stubPhone } from "../utils/phone";
import { LocationSpy } from "./locationSpy";
import {
  calls,
  onResults,
  openLobby,
  press,
  result,
  server
} from "./resultsHarness";

const socket = createFakeSocket();
vi.mock("../../src/context/useSocket", () => ({ useSocket: () => socket }));
vi.mock("../../src/utils/soundManager", () => ({
  playClickSound: vi.fn(),
  switchBackgroundMusic: vi.fn()
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));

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

// Nothing carries a guest's scores over, so the words promise only the ones to come.
const offer = () =>
  screen.queryByRole("link", {
    name: "Sign up to keep your scores from now on"
  });

describe("what the results offer and guard", () => {
  // A guest has no other way to keep the match: the banner is hidden in a lobby.
  it("offers a guest sign-up, and an account nothing of the kind", async () => {
    await openLobby();
    expect(offer()).not.toBeInTheDocument();

    await act(async () => store.dispatch(setGuest("alex")));

    expect(offer()).toHaveAttribute("href", "/auth/signup");
  });

  // One guard for the three: leaving in the middle of a replay would have the start refused.
  it("sends no leave while playing again is under way", async () => {
    let answerReady;
    server.held = {
      path: "/api/lobby/ready/abc123",
      answer: new Promise((resolve) => (answerReady = resolve))
    };
    await openLobby({ gameType: "solo-classic" });

    await press("Play again");
    await press("Leave");
    await act(async () => answerReady());

    expect(calls).toEqual([
      "/api/lobby/ready/abc123",
      "/api/lobby/startlobby/abc123"
    ]);
  });
});

describe("the sign-up offer on a guest's results", () => {
  let place;
  const openAsGuest = async () => {
    await openLobby(
      undefined,
      <LocationSpy onLocation={({ pathname }) => (place = pathname)} />
    );
    await act(async () => store.dispatch(setGuest("alex")));
    await act(async () => fireEvent.click(offer()));
  };

  // Or the guest's lobby would stay behind with nobody able to return to it.
  it("leaves the lobby before it opens sign-up", async () => {
    await openAsGuest();

    expect(calls).toEqual(["/api/lobby/leave/abc123"]);
    expect(place).toBe("/auth/signup");
  });

  it("stays on the results when the lobby could not be left", async () => {
    server.refused = "/api/lobby/leave/abc123";

    await openAsGuest();

    expect(onResults()).toBe(true);
    expect(place).toBe("/play/abc123");
  });
});

// The draft outlives a match, so a change can still be there if the match started elsewhere.
describe("play again with settings that are not saved", () => {
  const finished = async () => {
    await openLobby({
      gameType: "solo-classic",
      host: "alex",
      gameState: { v: 5, currentQuestion: 0, playerStates: {} }
    });
    fireEvent.change(screen.getByLabelText("Number of Questions:"), {
      target: { value: "7" }
    });
    await act(async () =>
      socket.fire("updateState", {
        gameState: {
          v: 6,
          currentQuestion: 0,
          playerStates: {},
          lastMatch: { alex: result(500, 5, 2, 50) }
        }
      })
    );
  };

  it("asks first, and undo readies and starts", async () => {
    await finished();

    await press("Play again");
    expect(
      screen.getByRole("dialog", { name: "You have unsaved settings" })
    ).toBeInTheDocument();
    expect(calls).toEqual([]);

    await press("Undo and start");
    expect(calls).toEqual([
      "/api/lobby/ready/abc123",
      "/api/lobby/startlobby/abc123"
    ]);
  });
});

// A tablet turned on the results must not have the focus taken from where the player put it.
describe("the focus on the results", () => {
  it("is moved as they appear, not when the screen becomes a phone's", async () => {
    const screenSize = stubPhone();
    screenSize.resize(false);
    await openLobby(undefined, <NavigationBar />);

    await act(async () => screenSize.resize(true));

    expect(screen.getByRole("navigation")).not.toHaveFocus();
  });
});
