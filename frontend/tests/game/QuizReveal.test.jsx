import "@testing-library/jest-dom";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { updateSoundSettings } from "../../src/redux/soundSettingsSlice";
import {
  classicQuestion,
  installQuizHarness,
  openRound,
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

const showProfanities = (profanityEnabled) =>
  store.dispatch(
    updateSoundSettings({
      overallSound: 100,
      bgmVolume: 100,
      sfxVolume: 100,
      profanityEnabled
    })
  );
afterEach(() => showProfanities(false));

const answered = (selectedOption, answerTimeMs, verdict, more = {}) =>
  player({
    selectedOption,
    answerTimeMs,
    answerHistory: { 1: verdict },
    correctScore: 0,
    streakBonus: 0,
    ...more
  });
const silent = player({
  selectedOption: "",
  answerHistory: { 1: "missing" },
  correctScore: 0,
  streakBonus: 0
});

const knowledgeReveal = (playerStates, overrides = {}) =>
  openRound({
    answerRevealed: true,
    question: {
      question: "meme.jpg",
      difficulty: 1,
      correctOption: "Distracted Boyfriend",
      createdBy: "maker"
    },
    playerStates,
    ...overrides
  });

const table = {
  mute: silent,
  wrong: answered("asdfgh", 12400, "wrong", { near: false }),
  typo: answered("Distracted Boyfreind", 9000, "wrong", { near: true }),
  tester: answered("Distracted Boyfriend", 3140, "correct", {
    near: false,
    correctScore: 100,
    streakBonus: 20
  })
};

const rows = () =>
  within(screen.getByRole("list", { name: "Answers" })).getAllByRole(
    "listitem"
  );
const rowOf = (name) => rows().find((row) => within(row).queryByText(name));

describe("the reveal of a knowledge round", () => {
  it("shows the correct answer and who contributed the question", async () => {
    await renderQuiz(knowledgeReveal(table), "versus-knowledge");

    const card = screen.getByRole("region", { name: "Correct answer" });
    expect(card).toHaveTextContent("Distracted Boyfriend");
    expect(card).toHaveTextContent("Contributed by: maker");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("lists each answer with its time and points, fastest first", async () => {
    await renderQuiz(knowledgeReveal(table), "versus-knowledge");

    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringContaining("tester"),
      expect.stringContaining("typo"),
      expect.stringContaining("wrong"),
      expect.stringContaining("mute")
    ]);
    // 100 for the answer and 20 for the streak.
    expect(rowOf("tester")).toHaveTextContent("3.1 s");
    expect(rowOf("tester")).toHaveTextContent("+120");
    expect(rowOf("tester")).toHaveTextContent("+20 streak");
    expect(rowOf("typo")).toHaveTextContent("9.0 s");
    expect(rowOf("typo")).toHaveTextContent("+0");
    expect(rowOf("typo")).not.toHaveTextContent("streak");
    expect(rowOf("mute")).toHaveTextContent("(no answer)");
    expect(rowOf("mute")).not.toHaveTextContent("0.0 s");
  });

  it("tags only the near miss as close, and marks right and wrong by name", async () => {
    await renderQuiz(knowledgeReveal(table), "versus-knowledge");

    expect(rowOf("typo")).toHaveTextContent("≈ Close");
    expect(rowOf("wrong")).not.toHaveTextContent("Close");
    const mark = (name, verdict) =>
      within(rowOf(name)).queryByRole("img", { name: verdict });
    expect(mark("tester", "Correct")).not.toBeNull();
    expect(mark("wrong", "Wrong")).not.toBeNull();
    expect(mark("typo", "Wrong")).toBeNull();
  });

  it("lists nobody's answer while the round is open", async () => {
    await renderQuiz(
      openRound({ question: { question: "meme.jpg", difficulty: 1 } }),
      "versus-knowledge"
    );

    expect(screen.queryByRole("list", { name: "Answers" })).toBeNull();
  });

  it.each([
    [false, "f***"],
    [true, "fuck"]
  ])(
    "with Show Profanities %s shows a typed answer as %s",
    async (on, text) => {
      showProfanities(on);

      await renderQuiz(
        knowledgeReveal({ tester: answered("fuck", 1000, "wrong") }),
        "solo-knowledge"
      );

      expect(within(rowOf("tester")).getByText(text)).toBeInTheDocument();
    }
  );

  it("leaves the points to the team score in a co-op round", async () => {
    await renderQuiz(
      knowledgeReveal(table, {
        team: { teamScore: 120, teamCorrectScore: 100, teamStreakBonus: 20 }
      }),
      "coop-knowledge"
    );

    expect(screen.queryByText("Points")).toBeNull();
    expect(rowOf("tester")).not.toHaveTextContent("+");
    expect(screen.getByText(/Score: 120/)).toBeInTheDocument();
  });
});

describe("the reveal of a classic round", () => {
  it("names each pick by its option's text and keeps the marked options", async () => {
    await renderQuiz(
      openRound({
        answerRevealed: true,
        question: { ...classicQuestion, correctOption: 3 },
        playerStates: {
          tester: answered(3, 2000, "correct", { correctScore: 100 }),
          rival: answered(2, 4000, "wrong")
        }
      }),
      "versus-classic"
    );

    expect(within(rowOf("tester")).getByText("C")).toBeInTheDocument();
    expect(within(rowOf("rival")).getByText("B")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "C" })).toHaveClass("correct");
  });
});
