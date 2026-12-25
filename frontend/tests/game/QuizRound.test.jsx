import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Classic from "../../src/components/game/quiz/Classic.tsx";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import {
  barWidth,
  classicQuestion,
  closedRound,
  harness,
  iso,
  openRound,
  optionButtons,
  passTime,
  player,
  renderQuiz,
  runFrame,
  setVisibility,
  urls,
  installQuizHarness
} from "./quizRoundHarness.jsx";

vi.mock("../../src/context/useSocket", async () => {
  const { fakeSocket } = await import("./quizClock.js");
  return { useSocket: () => fakeSocket };
});
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
vi.mock("../../src/utils/soundManager", async () => ({
  ...(await vi.importActual("../../src/utils/soundManager")),
  playClickSound: vi.fn()
}));

installQuizHarness();

describe("round clock on the quiz screen", () => {
  it("shows the true time left when a tab hidden at question start is shown again", async () => {
    setVisibility("hidden");
    await renderQuiz(openRound());
    expect(screen.getByText("30.0s")).toBeInTheDocument();

    await passTime(20000);
    setVisibility("visible");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    await runFrame();

    expect(screen.getByText("10.0s")).toBeInTheDocument();
    expect(barWidth()).toBeCloseTo(100 / 3, 1);
  });

  // The results screen comes next, and its own button leads back to the lobby.
  it("names the results on the last round's button", async () => {
    await renderQuiz(closedRound({ currentQuestion: 3 }));

    expect(
      screen.getByRole("button", { name: /^Ready → Results/ })
    ).toBeInTheDocument();
  });

  it("counts the intermission down from its end and sends no reveal or advance request", async () => {
    await renderQuiz(closedRound());
    await passTime(3000);
    await runFrame();
    expect(
      screen.getByRole("button", { name: "Ready → Next Question (38s)" })
    ).toBeInTheDocument();

    await passTime(37500);
    await runFrame();

    expect(
      screen.getByRole("button", { name: "Ready → Next Question (0s)" })
    ).toBeInTheDocument();
    expect(
      urls().filter((url) => /revealanswer|advancelobby/.test(url))
    ).toEqual([]);
  });

  it("sends no reveal request when the question time runs out", async () => {
    await renderQuiz(openRound());

    await passTime(31000);
    await runFrame();

    expect(screen.getByText("0.0s")).toBeInTheDocument();
    expect(urls()).toEqual([]);
  });

  it("tells the server the player is ready", async () => {
    await renderQuiz(
      closedRound({
        playerStates: {
          tester: player({ ready: false }),
          rival: player({ ready: true }),
          gone: player({ absent: true })
        }
      })
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Ready/ }));
    });

    expect(harness.requests).toEqual([
      {
        url: expect.stringContaining("/api/lobby/intermission-ready/lobby-1"),
        body: { round: 1 }
      }
    ]);
  });

  it("shows how many players are ready once the player is ready", async () => {
    await renderQuiz(
      closedRound({
        playerStates: {
          tester: player({ ready: true }),
          rival: player({ ready: false })
        }
      })
    );

    expect(
      screen.getByRole("button", {
        name: "Waiting for others: 1/2 ready (41s)"
      })
    ).toBeDisabled();
  });
});

describe("Add Time", () => {
  const versus = (testerExtra, rivalExtra) =>
    openRound({
      closeAt: iso(35500),
      playerStates: {
        tester: player({ extraMs: testerExtra }),
        rival: player({ extraMs: rivalExtra })
      }
    });

  it("tells a player whose time ran out that another player's extra time still runs", async () => {
    await renderQuiz(versus(0, 5000));

    await passTime(31000);
    await runFrame();

    expect(screen.getByText("0.0s")).toBeInTheDocument();
    expect(barWidth()).toBe(0);
    // The live region holds a sentence that stays the same; the seconds sit outside it.
    expect(screen.getByRole("status")).toHaveTextContent(
      /^Time's up: waiting for 1 other player using Add Time$/
    );
    expect(screen.getByText("(4s)")).toBeInTheDocument();
    expect(screen.getByRole("status").parentElement).not.toHaveAttribute(
      "style"
    );
    expect(optionButtons().every((button) => button.disabled)).toBe(true);
    expect(screen.getByRole("button", { name: "Lock in" })).toBeDisabled();
  });

  it("gives the buyer their own extended countdown and keeps the bar within its border", async () => {
    store.dispatch(
      setUser({ username: "rival", verified: true, banned: false })
    );
    await renderQuiz(versus(0, 5000));

    await passTime(1000);
    await runFrame();
    expect(barWidth()).toBeLessThanOrEqual(100);

    await passTime(30000);
    await runFrame();

    expect(screen.getByText("4.0s")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(optionButtons().every((button) => !button.disabled)).toBe(true);
  });

  it("shows everyone the extended team countdown in co-op", async () => {
    await renderQuiz(
      openRound({ deadlineAt: iso(35000), closeAt: iso(35500) }),
      "coop-classic"
    );

    await passTime(31000);
    await runFrame();

    expect(screen.getByText("4.0s")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows no waiting state when nobody has extra time left", async () => {
    await renderQuiz(versus(0, 0));

    await passTime(31000);
    await runFrame();

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("option styling", () => {
  it("renders a revealed round whose answer key is outside the options", () => {
    store.dispatch(
      setUser({ username: "tester", verified: true, banned: false })
    );
    expect(() =>
      render(
        <Provider store={store}>
          <MemoryRouter>
            <Classic
              lobbyId="lobby-1"
              currentQuestion={1}
              totalQuestions={3}
              classicQuestion={{ ...classicQuestion, correctOption: 9 }}
              optionSelected={2}
              onOwnSelection={() => {}}
              inputsDisabled
              answerRevealed
              playerStates={{ tester: player() }}
              teamStates={undefined}
              profilePictures={{}}
              renderActions={() => null}
            />
          </MemoryRouter>
        </Provider>
      )
    ).not.toThrow();
    expect(screen.getByRole("button", { name: "B" })).toHaveClass("wrong");
  });
});
