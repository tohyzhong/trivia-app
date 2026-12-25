import "@testing-library/jest-dom";
import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { clearError } from "../../src/redux/errorSlice";
import { setGuest } from "../../src/redux/userSlice";
import {
  classicQuestion,
  closedRound,
  harness,
  installQuizHarness,
  openRound,
  passTime,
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

const revealOf = (_id, round = 1) =>
  closedRound({
    currentQuestion: round,
    question: { ...classicQuestion, _id, correctOption: 3 }
  });
const trigger = () =>
  screen.queryByRole("button", { name: /Report this question/ });
const open = async () => {
  fireEvent.click(trigger());
  await passTime(0);
};
const choose = async (name) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await passTime(0);
};
const reports = () =>
  harness.requests.filter(({ url }) => url.endsWith("/api/question-reports"));

describe("reporting a question at the reveal", () => {
  it("is not offered while the question is open", async () => {
    await renderQuiz(
      openRound({ question: { ...classicQuestion, _id: "q1" } })
    );

    expect(trigger()).not.toBeInTheDocument();
  });

  // Reports are for accounts: the server refuses a guest's.
  it("is not offered to a guest", async () => {
    store.dispatch(setGuest("Guest-ABCD2345"));

    await renderQuiz(revealOf("q1"));

    expect(
      screen.getByRole("group", { name: "Round answers" })
    ).toBeInTheDocument();
    expect(trigger()).not.toBeInTheDocument();
  });

  it.each([
    ["The answer is wrong", "Wrong answer"],
    ["The question is unclear", "Unclear"],
    ["The picture is broken", "Picture broken"],
    ["It is not suitable", "Not suitable"]
  ])("sends the question and the reason of %s", async (label, reason) => {
    await renderQuiz(revealOf("q1"));

    await open();
    await choose(label);

    expect(reports().map(({ body }) => body)).toEqual([
      { questionId: "q1", reason }
    ]);
    expect(screen.getByText(/Question reported/)).toBeInTheDocument();
    expect(trigger()).not.toBeInTheDocument();
  });

  it.each([
    ["Cancel", () => fireEvent.click(screen.getByText("Cancel"))],
    [
      "Escape",
      () =>
        fireEvent.keyDown(screen.getByText("It is not suitable"), {
          key: "Escape"
        })
    ]
  ])("closes the reasons on %s without sending", async (_, dismiss) => {
    await renderQuiz(revealOf("q1"));
    await open();

    dismiss();
    await passTime(0);

    expect(screen.queryByText("It is not suitable")).not.toBeInTheDocument();
    expect(reports()).toEqual([]);
    expect(trigger()).toHaveFocus();
  });

  it.each([
    ["Tab on the last choice", "Cancel", false],
    ["Shift+Tab on the first choice", "The answer is wrong", true]
  ])("closes the reasons on %s", async (_, name, shiftKey) => {
    await renderQuiz(revealOf("q1"));
    await open();

    fireEvent.keyDown(screen.getByText("It is not suitable"), { key: "Tab" });
    expect(screen.getByText("It is not suitable")).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("button", { name }), {
      key: "Tab",
      shiftKey
    });
    await passTime(0);

    expect(screen.queryByText("It is not suitable")).not.toBeInTheDocument();
    expect(reports()).toEqual([]);
    expect(trigger()).toHaveFocus();
  });

  it("ignores the button while a report is being sent", async () => {
    await renderQuiz(revealOf("q1"));
    global.fetch.mockReturnValueOnce(new Promise(() => {}));
    await open();
    await choose("The question is unclear");

    expect(trigger()).toHaveAttribute("aria-disabled", "true");
    await open();

    expect(screen.queryByText("It is not suitable")).not.toBeInTheDocument();
  });

  it("sends one report for two quick picks of a reason", async () => {
    await renderQuiz(revealOf("q1"));
    await open();
    const reason = screen.getByRole("button", {
      name: "The question is unclear"
    });

    // Both presses land before the sheet has closed.
    await act(async () => {
      reason.click();
      reason.click();
    });

    expect(reports()).toHaveLength(1);
  });

  it("keeps the button and shows the server's reason when it is refused", async () => {
    store.dispatch(clearError());
    await renderQuiz(revealOf("q1"));
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 429,
      json: async () => ({ message: "Too many reports." })
    });

    await open();
    await choose("The question is unclear");

    expect(store.getState().error).toMatchObject({
      errorMessage: "Too many reports.",
      success: false
    });
    expect(trigger()).toBeInTheDocument();
  });

  it("offers the next question's report afresh", async () => {
    const update = await renderQuiz(revealOf("q1"));
    await open();
    await choose("The question is unclear");

    await update(revealOf("q2", 2));

    expect(trigger()).toBeInTheDocument();
    expect(screen.queryByText(/Question reported/)).not.toBeInTheDocument();
  });
});
