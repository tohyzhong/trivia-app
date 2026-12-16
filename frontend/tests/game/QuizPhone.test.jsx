import "@testing-library/jest-dom";
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setLobby } from "../../src/redux/lobbySlice.tsx";
import { stubPhone } from "../utils/phone";
import {
  classicQuestion,
  closedRound,
  installQuizHarness,
  openRound,
  player,
  renderQuiz,
  selection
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

beforeEach(() => {
  store.dispatch(
    setLobby({
      lobbyId: "lobby-1",
      currency: 5000,
      powerups: { hintBoosts: 9, addTimes: 10, doublePoints: 10 },
      status: "in-progress"
    })
  );
});

const button = (name) => screen.getByRole("button", { name });

/** The elements come in this order for a screen reader and the Tab key. */
const expectInReadingOrder = (...elements) => {
  for (let i = 1; i < elements.length; i++) {
    expect(
      elements[i - 1].compareDocumentPosition(elements[i]) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  }
};

const knowledgeRound = () =>
  openRound({
    question: { question: "meme.jpg", difficulty: 1 },
    ownSelection: selection("Doge", false)
  });

const revealedClassic = () =>
  closedRound({
    question: {
      ...classicQuestion,
      correctOption: 3,
      explanation: "Because C."
    }
  });
const revealedKnowledge = () =>
  openRound({
    answerRevealed: true,
    question: { question: "meme.jpg", difficulty: 1, correctOption: "Doge" },
    ownSelection: selection("Doge", true),
    playerStates: {
      tester: player({
        selectedOption: "Doge",
        answerHistory: { 1: "correct" }
      }),
      rival: player({ selectedOption: "Cat", answerHistory: { 1: "wrong" } })
    }
  });

const marks = (name) => screen.queryAllByRole("img", { name });
const closeExplanation = () =>
  screen.queryByRole("button", { name: "Close explanation" });

describe.each([
  ["solo-classic", revealedClassic],
  ["solo-knowledge", revealedKnowledge]
])("The revealed explanation in %s", (gameType, round) => {
  it("opens from its icon and closes by its button", async () => {
    await renderQuiz(round(), gameType);

    fireEvent.click(screen.getByTitle("Show explanation"));
    fireEvent.click(closeExplanation());

    expect(closeExplanation()).toBeNull();
  });

  it("does not stay over the next question", async () => {
    const update = await renderQuiz(round(), gameType);
    fireEvent.click(screen.getByTitle("Show explanation"));
    expect(closeExplanation()).not.toBeNull();

    const next = round();
    await update({
      ...next,
      currentQuestion: 2,
      question: { ...next.question, question: "next" }
    });

    expect(closeExplanation()).toBeNull();
  });
});

describe("A question on a phone", () => {
  beforeEach(stubPhone);

  it("reads the answers, then Lock in, then the power-ups", async () => {
    await renderQuiz(openRound());

    expectInReadingOrder(
      screen.getByText("Question 1 / 3"),
      screen.getByText("Which one?"),
      button("D"),
      button("Lock in"),
      button("Hint Boost, 9 left"),
      button("Add Time, 10 left"),
      button("Double Points, 10 left")
    );
  });

  // A mark with a name, so that colour is not the only thing telling right from wrong.
  it("marks each typed answer as correct or wrong at the reveal", async () => {
    await renderQuiz(revealedKnowledge(), "versus-knowledge");

    // The player's own answer is marked in the list and beside "Submitted".
    expect(marks("Correct")).toHaveLength(2);
    expect(marks("Wrong")).toHaveLength(1);
  });

  it("reads the typed answer and Confirm before Lock in", async () => {
    await renderQuiz(knowledgeRound(), "solo-knowledge");

    expectInReadingOrder(
      screen.getByPlaceholderText("Meme Name"),
      button("Confirm"),
      button("Lock in"),
      button("Hint Boost, 9 left")
    );
  });
});

describe("A question on a wide screen", () => {
  it("leaves the typed answers to their colours", async () => {
    await renderQuiz(revealedKnowledge(), "versus-knowledge");

    expect(marks("Correct")).toHaveLength(0);
    expect(marks("Wrong")).toHaveLength(0);
  });

  it.each([
    ["solo-classic", openRound, () => button("A")],
    [
      "solo-knowledge",
      knowledgeRound,
      () => screen.getByPlaceholderText("Meme Name")
    ]
  ])(
    "keeps the power-ups and Lock in above the answer (%s)",
    async (gameType, round, answer) => {
      await renderQuiz(round(), gameType);

      expect(screen.getByText("Question 1 / 3")).toBeInTheDocument();
      expectInReadingOrder(
        button("Hint Boost, 9 left"),
        button("Lock in"),
        answer()
      );
    }
  );
});
