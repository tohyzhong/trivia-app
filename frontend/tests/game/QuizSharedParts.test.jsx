import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AnswerHistoryBar from "../../src/components/game/quiz/AnswerHistoryBar.tsx";
import Classic from "../../src/components/game/quiz/Classic.tsx";
import KnowledgeAnswerInput from "../../src/components/game/quiz/KnowledgeAnswerInput.tsx";
import PlayersAnswers from "../../src/components/game/quiz/PlayersAnswers.tsx";
import ScoreLine from "../../src/components/game/quiz/ScoreLine.tsx";
import store from "../../src/redux/store.tsx";
import { Provider } from "react-redux";
import {
  classicQuestion,
  harness,
  installQuizHarness,
  openRound,
  passTime,
  player,
  renderQuiz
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

const dotColors = (container) =>
  [...container.querySelectorAll(".answer-history-item")].map((dot) =>
    [...dot.classList].find((name) => name !== "answer-history-item")
  );

describe("answer history bar", () => {
  const playerRounds = {
    1: "wrong",
    2: "correct",
    3: "correct",
    4: "wrong",
    5: "skipped",
    6: "correct"
  };

  it("shows the last five rounds of a player: green right, red wrong, grey otherwise", () => {
    const { container } = render(
      <AnswerHistoryBar
        playerStates={{ tester: { score: 0, answerHistory: playerRounds } }}
        user="tester"
      />
    );

    expect(dotColors(container)).toEqual([
      "green",
      "green",
      "red",
      "grey",
      "green"
    ]);
  });

  it("names the same rounds in text for a reader who cannot see the colours", () => {
    render(
      <AnswerHistoryBar
        playerStates={{ tester: { score: 0, answerHistory: playerRounds } }}
        user="tester"
      />
    );

    expect(
      screen.getByRole("img", {
        name: "Round results: correct, correct, wrong, unanswered, correct"
      })
    ).toBeInTheDocument();
  });

  it("shows the team's rounds in a team game, whatever the player's own history", () => {
    const { container } = render(
      <AnswerHistoryBar
        teamStates={{
          teamAnswerHistory: {
            1: ["wrong"],
            2: ["missing"],
            3: ["correct", {}]
          }
        }}
        playerStates={{ tester: { score: 0, answerHistory: { 1: "correct" } } }}
        user="tester"
      />
    );

    expect(dotColors(container)).toEqual(["red", "grey", "green"]);
  });

  it("shows no dots, and says so, for a team that has scored no round yet", () => {
    const { container } = render(
      <AnswerHistoryBar
        teamStates={{ teamScore: 0 }}
        playerStates={{ tester: player() }}
        user="tester"
      />
    );

    expect(dotColors(container)).toEqual([]);
    expect(
      screen.getByRole("img", { name: "Round results: none yet" })
    ).toBeInTheDocument();
  });
});

describe("score line", () => {
  it("shows the player's own score and its parts", () => {
    render(
      <ScoreLine
        className="score-display"
        playerStates={{
          tester: {
            score: 7,
            correctScore: 5,
            streakBonus: 2,
            answerHistory: {}
          }
        }}
        user="tester"
      />
    );

    expect(
      screen.getByText("Score: 7 (+5 (Correct Score) +2 (Streak Bonus))")
    ).toHaveClass("score-display");
  });

  it("shows the team's score in a team game and zeros for what the server has not sent", () => {
    render(
      <ScoreLine
        className="score-display"
        teamStates={{ teamScore: 9 }}
        playerStates={{ tester: { score: 1, answerHistory: {} } }}
        user="tester"
      />
    );

    expect(
      screen.getByText("Score: 9 (+0 (Correct Score) +0 (Streak Bonus))")
    ).toBeInTheDocument();
  });
});

describe("team vote avatars on a revealed classic round", () => {
  const renderTeamRound = (teamAnswerHistory) =>
    render(
      <Provider store={store}>
        <Classic
          lobbyId="lobby-1"
          currentQuestion={2}
          totalQuestions={3}
          classicQuestion={{ ...classicQuestion, correctOption: 1 }}
          optionSelected={1}
          onOwnSelection={() => {}}
          inputsDisabled
          answerRevealed
          playerStates={{ tester: player() }}
          teamStates={{ teamScore: 4, teamAnswerHistory }}
          profilePictures={{}}
          renderActions={() => null}
        />
      </Provider>
    );
  const optionOf = (name) => screen.getByRole("button", { name }).parentElement;

  it("shows who voted for each option of this round, five at most and a count for the rest", () => {
    renderTeamRound({
      1: ["wrong", {}],
      2: ["correct", { 1: ["ann", "bob"], 3: ["a", "b", "c", "d", "e", "f"] }]
    });

    const first = within(optionOf("A"));
    expect(first.getByAltText("ann")).toBeInTheDocument();
    expect(first.getByAltText("bob")).toBeInTheDocument();
    expect(within(optionOf("B")).queryByRole("img")).not.toBeInTheDocument();
    const third = within(optionOf("C"));
    expect(third.getAllByRole("img")).toHaveLength(5);
    expect(third.getByText("+1 more")).toHaveAttribute("title", "f");
  });

  it("shows no voters, and does not fail, when the team has no history yet", () => {
    renderTeamRound(undefined);

    expect(screen.queryByText(/more$/)).not.toBeInTheDocument();
    expect(screen.queryByAltText("ann")).not.toBeInTheDocument();
  });
});

describe("revealed answers of the players on a knowledge round", () => {
  it("colours a bubble green when the server marked it correct and red otherwise, and names the picture", () => {
    render(
      <PlayersAnswers
        round={2}
        playerStates={{
          ann: {
            score: 0,
            answerHistory: { 2: "correct" },
            selectedOption: "doge"
          },
          bob: {
            score: 0,
            answerHistory: { 2: "wrong" },
            selectedOption: "Pepe"
          },
          cat: { score: 0, answerHistory: {}, selectedOption: "" }
        }}
        profilePictures={{}}
      />
    );

    const colour = (name) =>
      screen.getByText(name).style.getPropertyValue("--bg-color");
    expect(colour("doge")).toBe("var(--color-green)");
    expect(colour("Pepe")).toBe("var(--color-red)");
    expect(colour("(no answer)")).toBe("var(--color-red)");
    expect(screen.getByAltText("ann")).toBeInTheDocument();
  });
});

describe("Confirm button of a knowledge answer", () => {
  const renderInput = (canConfirm) =>
    render(
      <KnowledgeAnswerInput
        value="Doge"
        onChange={() => {}}
        onSubmit={() => {}}
        placeholder="Meme Name"
        disabled={false}
        canConfirm={canConfirm}
        className=""
      />
    );

  it("tells assistive technology when it cannot confirm", () => {
    renderInput(false);

    expect(screen.getByRole("button", { name: "Confirm" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
  });

  it("is live when there is text to confirm", () => {
    renderInput(true);

    const button = screen.getByRole("button", { name: "Confirm" });
    expect(button).toHaveAttribute("aria-disabled", "false");
    expect(button).not.toHaveClass("disabled");
  });
});

describe("leaving from the quiz screen", () => {
  const leaveWith = async (reply) => {
    store.dispatch({ type: "error/clearError" });
    const handleLeave = vi.fn();
    await renderQuiz(openRound(), "solo-classic", handleLeave);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        harness.requests.push({ url, body: JSON.parse(init.body) });
        return reply;
      })
    );

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    await passTime(0);
    return handleLeave;
  };

  it("tells the server which player leaves which lobby, then leaves", async () => {
    const handleLeave = await leaveWith({ ok: true, json: async () => ({}) });

    expect(harness.requests).toContainEqual({
      url: expect.stringMatching(/\/api\/lobby\/leave\/lobby-1$/),
      body: { player: "tester" }
    });
    expect(handleLeave).toHaveBeenCalledTimes(1);
  });

  it("leaves when the server says the player is already out", async () => {
    const handleLeave = await leaveWith({
      ok: false,
      status: 404,
      json: async () => ({ message: "Lobby not found or player not in lobby." })
    });

    expect(handleLeave).toHaveBeenCalledTimes(1);
    expect(store.getState().error.errorMessage).toBeNull();
  });

  it("stays and shows an error when the server fails", async () => {
    const handleLeave = await leaveWith({
      ok: false,
      status: 500,
      json: async () => ({ message: "Server error" })
    });

    expect(handleLeave).not.toHaveBeenCalled();
    expect(store.getState().error.errorMessage).toBe("Error leaving lobby.");
    expect(screen.getByRole("button", { name: "Leave" })).toBeInTheDocument();
  });
});
