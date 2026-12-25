import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import { createFakeSocket } from "./fakeSocket";
import { resetStore } from "./lobbySessionHarness";
import { onResults, openLobby, result } from "./resultsHarness";

const socket = createFakeSocket();
vi.mock("../../src/context/useSocket", () => ({ useSocket: () => socket }));
vi.mock("../../src/utils/soundManager", () => ({
  playClickSound: vi.fn(),
  switchBackgroundMusic: vi.fn()
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));

// The first match of a day: 20 + 45 + 50 XP takes level 8 past its 275 XP.
const levelledUp = {
  gained: 115,
  level: 9,
  xp: 90,
  xpToNext: 300,
  prestige: 0,
  levelUps: [9],
  levelCoins: 25
};

const open = (xp) =>
  openLobby({
    gameState: {
      v: 5,
      currentQuestion: 0,
      playerStates: {},
      lastMatch: { alex: { ...result(780, 9, 4, 90), ...(xp && { xp }) } }
    }
  });

const summary = () => screen.queryByRole("region", { name: "Experience" });

beforeEach(() => {
  sessionStorage.clear();
  resetStore("alex");
});

afterEach(() => vi.unstubAllGlobals());

describe("the XP of a finished match", () => {
  it("shows what was gained, where the level stands and what the level-up paid", async () => {
    await open(levelledUp);

    const xp = within(summary());
    expect(xp.getByText("+115 XP")).toBeInTheDocument();
    expect(xp.getByText("Level 9")).toBeInTheDocument();
    expect(xp.getByText("90 / 300 XP")).toBeInTheDocument();
    expect(xp.getByText("▲ Level up! +25 coins")).toBeInTheDocument();
  });

  it("rounds a fraction down and says nothing of a level that did not change", async () => {
    await open({
      ...levelledUp,
      gained: 42.5,
      xp: 42.5,
      levelUps: [],
      levelCoins: 0
    });

    expect(within(summary()).getByText("+42 XP")).toBeInTheDocument();
    expect(within(summary()).queryByText(/Level up/)).not.toBeInTheDocument();
  });

  it("is left out when the match paid this player none", async () => {
    await open();

    expect(onResults()).toBe(true);
    expect(summary()).not.toBeInTheDocument();
  });
});
