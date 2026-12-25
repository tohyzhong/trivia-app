import "@testing-library/jest-dom";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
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

describe("the quiz screen of a Quick Draw match", () => {
  const tag = () => screen.queryByText("Quick Draw");
  const reading = () => screen.queryByText(/Reading time/);

  it("is known by the reading time the server sends", async () => {
    await renderQuiz(openRound({ readingMs: 2000 }));

    expect(tag()).toBeInTheDocument();
    expect(reading()).toHaveTextContent("Reading time: 2 s.");
  });

  it("is not taken for one without it", async () => {
    await renderQuiz(openRound());

    expect(tag()).not.toBeInTheDocument();
    expect(reading()).not.toBeInTheDocument();
  });

  it("stays one in a round the server gives no window", async () => {
    await renderQuiz(openRound({ readingMs: null }));

    expect(tag()).toBeInTheDocument();
    expect(reading()).not.toBeInTheDocument();
  });
});
