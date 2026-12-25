import { describe, expect, it, vi } from "vitest";
import {
  closedRound,
  installQuizHarness,
  openRound,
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

const marked = () => document.querySelector("[data-question-open]");

describe("the mark of an open question", () => {
  it("covers the question and the players beside it until the reveal", async () => {
    const next = await renderQuiz(openRound());

    const quiz = marked();
    expect(quiz.querySelector(".question-display-container")).not.toBeNull();
    expect(quiz.querySelector(".stats-chat-container")).not.toBeNull();

    const card = document.querySelector(".question-display-container");
    await next(closedRound());

    expect(marked()).toBeNull();
    // the same nodes: a rebuilt screen would start every loop again
    expect(document.querySelector(".question-display-container")).toBe(card);
  });
});
