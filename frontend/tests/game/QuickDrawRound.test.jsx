import "@testing-library/jest-dom";
import React from "react";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import GameChat from "../../src/components/game/gamelobby/GameChat.tsx";
import RevealPanel from "../../src/components/game/quiz/RevealPanel.tsx";
import RoundTimer from "../../src/components/game/quiz/RoundTimer.tsx";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

// A revealed Quick Draw round: the server's points order the correct answers.
const revealed = {
  amy: {
    score: 720,
    correctScore: 720,
    answerTimeMs: 6000,
    selectedOption: 1,
    answerHistory: { 1: "correct" }
  },
  bob: {
    score: 905,
    correctScore: 905,
    answerTimeMs: 3000,
    selectedOption: 1,
    answerHistory: { 1: "correct" }
  },
  cat: {
    score: 0,
    correctScore: 0,
    answerTimeMs: 1000,
    selectedOption: 2,
    answerHistory: { 1: "wrong" }
  }
};

describe("the score summary", () => {
  const summary = (playerStates, quickDraw) =>
    render(
      <Provider store={store}>
        <GameChat
          lobbyId="L1"
          chatMessages={[]}
          playerStates={playerStates}
          gameType="versus-classic"
          quickDraw={quickDraw}
        />
      </Provider>
    );
  const row = (name) => screen.getByText(name).closest(".player-stat-row");

  it("badges the fastest correct answer of a Quick Draw round with its time", () => {
    summary(revealed, true);

    expect(row("bob")).toHaveTextContent("1st");
    expect(row("bob")).toHaveTextContent("3.0 s");
    expect(row("amy")).not.toHaveTextContent(/1st|2nd| s$/);
    expect(row("cat")).not.toHaveTextContent("1st");
  });

  it("badges nobody outside Quick Draw", () => {
    summary(revealed, false);

    expect(screen.queryByText("1st")).not.toBeInTheDocument();
  });

  it("badges nobody who plays alone", () => {
    summary({ bob: revealed.bob }, true);

    expect(screen.queryByText("1st")).not.toBeInTheDocument();
  });
});

describe("the reveal list", () => {
  const list = (playerStates) =>
    render(
      <Provider store={store}>
        <RevealPanel
          round={1}
          playerStates={playerStates}
          profilePictures={{}}
          options={["A", "B"]}
          team={false}
          quickDraw
        />
      </Provider>
    );
  const badgeOf = (name) =>
    screen.getByText(name).closest("li").querySelector(".place-badge");

  it("places the correct answers by their points", () => {
    list(revealed);

    expect(badgeOf("bob")).toHaveTextContent("1st");
    expect(badgeOf("amy")).toHaveTextContent("2nd");
    expect(badgeOf("cat")).toBeNull();
  });

  it("gives equal points the same place", () => {
    list({ amy: revealed.bob, bob: revealed.bob, cat: revealed.amy });

    expect(badgeOf("amy")).toHaveTextContent("1st");
    expect(badgeOf("bob")).toHaveTextContent("1st");
    expect(badgeOf("cat")).toHaveTextContent("3rd");
  });
});

describe("the countdown bar", () => {
  const view = { barPercent: 100, timeLeftMs: 20000, waitingOn: null };

  it("draws the reading time as its own segment and says so", () => {
    const { container } = render(
      <RoundTimer
        view={{ ...view, readingPercent: 10, readingMs: 2000 }}
        answerRevealed={false}
      />
    );

    const segment = container.querySelector(".question-timer-reading");
    expect(segment.style.getPropertyValue("--reading-share")).toBe("0.1");
    // Beside the bar, not inside it, so the bar stays the box the time left is placed against.
    expect(segment.parentElement).toHaveClass("question-timer-container");
    expect(
      screen.getByText("Reading time: 2 s. Speed points start after it.")
    ).toBeInTheDocument();
  });

  it("keeps no reading line once the answer is shown", () => {
    render(
      <RoundTimer
        view={{ ...view, readingPercent: 0, readingMs: 2000 }}
        answerRevealed
      />
    );

    expect(screen.queryByText(/Reading time/)).not.toBeInTheDocument();
  });

  it("has neither in a match that scores otherwise", () => {
    const { container } = render(
      <RoundTimer
        view={{ ...view, readingPercent: 0 }}
        answerRevealed={false}
      />
    );

    expect(container.querySelector(".question-timer-reading")).toBeNull();
    expect(screen.queryByText(/Reading time/)).not.toBeInTheDocument();
  });
});
