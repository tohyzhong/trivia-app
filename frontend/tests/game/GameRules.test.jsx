import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import GameSettings from "../../src/components/game/gamelobby/GameSettings.tsx";
import { WithDraft } from "./WithDraft";
import { gameDescription } from "../../src/components/game/gamelobby/gameRules.ts";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const MODES = ["solo", "coop", "versus"];
const FORMATS = ["classic", "knowledge"];
const ALL = MODES.flatMap((mode) =>
  FORMATS.map((format) => `${mode}-${format}`)
);

// Expected wording comes from the server's scoring: a correct answer is worth 40 to 100 points, the full
// 100 within 3 seconds, a streak adds 10 per round for up to 5 rounds, 1 coin per 100 points.
describe("rules text", () => {
  it.each(ALL)("states the scoring of %s", (gameType) => {
    const { rules, coins } = gameDescription(gameType);
    const text = rules.join("\n");

    expect(text).toContain("within 3 seconds earns the full 100 points");
    expect(text).toContain("The lowest score for a correct answer is 40");
    expect(text).toContain("(up to 5) adds 10 bonus points (10 - 50)");
    expect(coins).toMatch(/^1 coin for every 100 points of your/);
  });

  it("asks a classic game for an option and a knowledge game for typed text with suggestions", () => {
    expect(gameDescription("solo-classic").rules[0]).toBe(
      "Select the correct option before the time runs out"
    );
    expect(gameDescription("solo-classic").rules.join("\n")).not.toMatch(
      /dropdown/
    );
    const knowledge = gameDescription("solo-knowledge").rules;
    expect(knowledge[0]).toBe("Enter your answer before the time runs out");
    expect(knowledge[1]).toMatch(/dropdown/);
  });

  it("lists the same rules for both formats apart from how to answer", () => {
    const classic = gameDescription("solo-classic").rules;
    const knowledge = gameDescription("solo-knowledge").rules;

    // Solo classic: how to answer, then four lines of scoring.
    expect(classic).toHaveLength(5);
    // A knowledge game has two lines about answering, a classic game one.
    expect(classic.slice(1)).toEqual(knowledge.slice(2));
  });

  it.each(["coop-classic", "coop-knowledge"])(
    "explains the team vote of %s and shares the team score",
    (gameType) => {
      const { rules, leaderboard } = gameDescription(gameType);

      expect(rules.join("\n")).toContain("the one with the most votes");
      expect(rules.join("\n")).toContain(
        'the round counts as "Correct" when the correct answer is one of them'
      );
      expect(leaderboard).toContain("team score ÷ players still in the game");
    }
  );

  it.each(["versus-classic", "versus-knowledge"])(
    "gives %s its own score and no team figures",
    (gameType) => {
      const { rules, leaderboard, history } = gameDescription(gameType);

      expect(rules.join("\n")).toContain(
        "The top half of players by score win"
      );
      expect(leaderboard).not.toContain("÷");
      expect(history).not.toMatch(/team/i);
    }
  );

  it.each(["solo-classic", "solo-knowledge"])(
    "has no vote or team wording in %s",
    (gameType) => {
      const description = gameDescription(gameType);

      expect(JSON.stringify(description)).not.toMatch(/vote|team|÷/i);
    }
  );

  it("has no description for a type it does not know", () => {
    ["", "classic", "duo-classic", "solo-trivia", "__proto__-classic"].forEach(
      (gameType) => expect(gameDescription(gameType)).toBeNull()
    );
  });
});

describe("rules popup of the lobby settings", () => {
  const openRules = (gameType) => {
    store.dispatch(setUser({ username: "alice", verified: true }));
    render(
      <Provider store={store}>
        <MemoryRouter>
          <WithDraft
            settings={{
              numQuestions: 5,
              timePerQuestion: 20,
              difficulty: 3,
              categories: [],
              name: "Friday",
              publicVisible: false
            }}
          >
            {(draft) => (
              <GameSettings
                lobbyId="L1"
                host="alice"
                gameType={gameType}
                gameSettings={{
                  numQuestions: 5,
                  timePerQuestion: 20,
                  difficulty: 3,
                  categories: [],
                  name: "Friday",
                  publicVisible: false
                }}
                draft={draft}
              />
            )}
          </WithDraft>
        </MemoryRouter>
      </Provider>
    );
    fireEvent.click(document.querySelector(".game-lobby-settings-header svg"));
  };

  it("numbers every rule once, in order", () => {
    openRules("coop-knowledge");

    const numbers = [
      ...document.querySelectorAll(".game-description .tabbed-text")
    ]
      .map((line) => line.textContent.match(/^(\d+)\. /)?.[1])
      .filter(Boolean);

    expect(numbers).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
  });

  it("shows the title, stats and coins of the game type", () => {
    openRules("versus-knowledge");

    expect(
      screen.getByRole("heading", {
        name: "Versus Knowledge Mode: Compete against other players in an open-ended battle"
      })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^1 coin for every 100 points/)
    ).toBeInTheDocument();
    expect(screen.queryByText(/÷/)).not.toBeInTheDocument();
    expect(screen.queryByText(/team/i)).not.toBeInTheDocument();
  });
});

describe("scoring constants", () => {
  it("equal the server's", async () => {
    const server = await import("../../../backend/game/rules.js");
    const shown =
      await import("../../src/components/game/gamelobby/gameRules.ts");

    expect({
      FAST_ANSWER_SECONDS: shown.FAST_ANSWER_SECONDS,
      MAX_ANSWER_POINTS: shown.MAX_ANSWER_POINTS,
      MIN_ANSWER_POINTS: shown.MIN_ANSWER_POINTS,
      STREAK_POINTS: shown.STREAK_POINTS,
      STREAK_ROUNDS: shown.STREAK_ROUNDS,
      POINTS_PER_COIN: shown.POINTS_PER_COIN
    }).toEqual({
      FAST_ANSWER_SECONDS: server.FAST_ANSWER_SECONDS,
      MAX_ANSWER_POINTS: server.MAX_ANSWER_POINTS,
      MIN_ANSWER_POINTS: server.MIN_ANSWER_POINTS,
      STREAK_POINTS: server.STREAK_POINTS,
      STREAK_ROUNDS: server.STREAK_ROUNDS,
      POINTS_PER_COIN: server.POINTS_PER_COIN
    });
  });
});

describe("the mode cards' scoring rules", () => {
  // The suite runs in shuffled order, so a later import must get the real constants again.
  afterEach(() => {
    vi.doUnmock("../../src/components/game/gamelobby/gameRules.ts");
    vi.resetModules();
  });

  it("are generated from those constants", async () => {
    vi.resetModules();
    vi.doMock("../../src/components/game/gamelobby/gameRules.ts", () => ({
      FAST_ANSWER_SECONDS: 7,
      MAX_ANSWER_POINTS: 900,
      MIN_ANSWER_POINTS: 11
    }));
    const { modes } = await import("../../src/components/game/gameModes.ts");

    expect(modes.map((mode) => mode.rule).filter(Boolean)).toEqual([
      "Full 900 points within 7 seconds, at least 11 if right.",
      "Full 900 points within 7 seconds, at least 11 if right."
    ]);
  });
});
