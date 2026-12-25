import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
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

  it.each(["versus-classic", "versus-knowledge"])(
    "states which wins of %s the leaderboard counts",
    (gameType) => {
      const { rules, leaderboard } = gameDescription(gameType);
      const text = rules.join("\n");

      expect(text).toContain(
        "at least one opponent answered at least half of the questions"
      );
      expect(text).toContain(
        "A win stops counting once you have 3 counted wins that day (UTC) against every opponent who played in it"
      );
      expect(text).toContain("coins and points are not affected");
      expect(leaderboard).toContain("a win for the top half when it counts");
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
    // The rules popup, not the settings behind it, which offer a versus lobby teams.
    const popup = within(document.querySelector(".popup-content"));
    expect(popup.queryByText(/team/i)).not.toBeInTheDocument();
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

  it("mirror the server's Quick Draw, crowd and Meme 20 Questions figures", async () => {
    const [shown, quickDraw, crowd, twentyq, server] = await Promise.all([
      import("../../src/components/game/gamelobby/gameRules.ts"),
      import("../../../backend/game/quickDraw.js"),
      import("../../../backend/game/crowd.js"),
      import("../../../backend/game/twentyq.js"),
      import("../../../backend/utils/validate.js")
    ]);

    expect(shown.QUICKDRAW_COIN_DIVISOR).toBe(quickDraw.QUICKDRAW_COIN_DIVISOR);
    const scores = quickDraw.quickDrawScores(
      { fast: 0, slow: 10_000 },
      10_000,
      0
    );
    expect(scores.fast.coinPoints).toBe(
      shown.QUICKDRAW_BASE_POINTS + shown.QUICKDRAW_SPEED_POINTS
    );
    expect(scores.fast.points - scores.fast.coinPoints).toBe(
      shown.QUICKDRAW_RANK_POINTS
    );
    expect(
      quickDraw.readingWindowMs({ question: "two words" }, "classic")
    ).toBe(shown.QUICKDRAW_MIN_READING_SECONDS * 1000);
    expect(
      quickDraw.readingWindowMs(
        { question: Array(100).fill("word").join(" ") },
        "classic"
      )
    ).toBe(shown.QUICKDRAW_MAX_READING_SECONDS * 1000);
    expect(quickDraw.readingWindowMs({ question: "x" }, "knowledge")).toBe(
      shown.QUICKDRAW_PICTURE_READING_SECONDS * 1000
    );

    const crowdTable = Object.fromEntries(
      ["rarehunt", "crowdmatch"].map((ruleset) => [
        ruleset,
        Object.fromEntries(
          crowd.CROWD_TIERS.map((tier) => [
            tier,
            crowd.crowdPoints(ruleset, tier)
          ])
        )
      ])
    );
    expect(shown.CROWD_POINTS).toEqual(crowdTable);
    expect(Object.keys(shown.CROWD_POINTS.rarehunt)).toEqual(crowd.CROWD_TIERS);

    expect({
      questions: shown.TWENTYQ_QUESTIONS,
      guesses: shown.TWENTYQ_GUESSES,
      roundSeconds: shown.TWENTYQ_ROUND_SECONDS
    }).toEqual({
      questions: twentyq.MAX_QUESTIONS,
      guesses: twentyq.MAX_GUESSES,
      roundSeconds: twentyq.TWENTYQ_ROUND_SECONDS
    });

    const longest = "a".repeat(shown.TWENTYQ_MAX_LENGTH);
    expect(
      server.schemas.twentyq.safeParse({ round: 1, text: longest }).success
    ).toBe(true);
    expect(
      server.schemas.twentyq.safeParse({ round: 1, text: `${longest}a` })
        .success
    ).toBe(false);
    const answer = "a".repeat(shown.CROWD_ANSWER_MAX);
    expect(server.schemas.submit.safeParse({ option: answer }).success).toBe(
      true
    );
    expect(
      server.schemas.submit.safeParse({ option: `${answer}a` }).success
    ).toBe(false);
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
