import "@testing-library/jest-dom";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, vi } from "vitest";
import QuizDisplay from "../../src/components/game/quiz/QuizDisplay.tsx";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import { iso, listeners, markStart } from "./quizClock.js";

export { iso, listeners };

// Animation frames wait in a queue the test runs, so a hidden tab (no frames) can be played.
let frames = new Map();
let nextFrame = 1;
export const runFrame = () =>
  act(() => {
    const due = [...frames.values()];
    frames = new Map();
    due.forEach((callback) => callback(performance.now()));
  });
export const passTime = (ms) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
export const setVisibility = (state) =>
  Object.defineProperty(document, "visibilityState", {
    value: state,
    configurable: true
  });

export const classicQuestion = {
  question: "Which one?",
  options: ["A", "B", "C", "D"],
  category: "General",
  difficulty: 1
};
export const player = (overrides = {}) => ({
  score: 0,
  answerHistory: {},
  ...overrides
});
export const openRound = (overrides = {}) => ({
  currentQuestion: 1,
  question: classicQuestion,
  answerRevealed: false,
  lastUpdate: iso(0),
  deadlineAt: iso(30000),
  closeAt: iso(30500),
  intermissionEnd: null,
  lockedCount: 0,
  playerStates: { tester: player() },
  ...overrides
});
export const closedRound = (overrides = {}) =>
  openRound({
    answerRevealed: true,
    question: { ...classicQuestion, correctOption: 3 },
    intermissionEnd: iso(40500),
    ...overrides
  });
export const selection = (option, locked) => ({
  round: 1,
  option,
  at: iso(1000),
  locked
});

// What the test shares with the code under it: every request the screen sent, and a lock reply to hold back
// so that a later message can overtake it.
export const harness = { requests: [], heldLockReply: null };

/** Fake clock, animation frames, fetch and a signed-in player for each test of the calling file. */
export const installQuizHarness = () => {
  beforeEach(() => {
    listeners.clear();
    harness.heldLockReply = null;
    harness.requests = [];
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
        "performance",
        "Date"
      ]
    });
    markStart();
    frames = new Map();
    vi.stubGlobal("requestAnimationFrame", (callback) => {
      frames.set(nextFrame, callback);
      return nextFrame++;
    });
    vi.stubGlobal("cancelAnimationFrame", (id) => frames.delete(id));
    setVisibility("visible");
    // The server confirms a lock request by echoing the pick with the flag asked for.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        const body = init?.body ? JSON.parse(init.body) : {};
        harness.requests.push({ url, body });
        if (url.includes("/lock/") && harness.heldLockReply) {
          return harness.heldLockReply;
        }
        return {
          ok: true,
          json: async () =>
            url.includes("/lock/")
              ? { ownSelection: selection(2, body.locked) }
              : []
        };
      })
    );
    store.dispatch(
      setUser({ username: "tester", verified: true, banned: false })
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
};

export const renderQuiz = async (
  state,
  gameType = "solo-classic",
  handleLeave = () => {},
  props = {},
  ruleset
) => {
  const screenOf = (gameState) => (
    <Provider store={store}>
      <MemoryRouter>
        <QuizDisplay
          lobbyId="lobby-1"
          lobbyChat={[]}
          profilePictures={{}}
          gameType={gameType}
          ruleset={ruleset}
          gameState={gameState}
          serverNow={new Date(iso(0))}
          timeLimit={30}
          totalQuestions={3}
          handleLeave={handleLeave}
          host="tester"
          {...props}
        />
      </MemoryRouter>
    </Provider>
  );
  const view = render(screenOf(state));
  await passTime(0);
  // The same screen with a newer state from the server.
  return async (next) => {
    view.rerender(screenOf(next));
    await passTime(0);
  };
};

export const optionButtons = () =>
  ["A", "B", "C", "D"].map((name) => screen.getByRole("button", { name }));
export const barWidth = () =>
  parseFloat(document.querySelector(".question-timer").style.width);
export const urls = () => harness.requests.map((request) => request.url);
