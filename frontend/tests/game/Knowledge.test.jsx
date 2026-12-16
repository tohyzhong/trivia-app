import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Knowledge from "../../src/components/game/quiz/Knowledge.tsx";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";

vi.mock("../../src/utils/soundManager", async () => ({
  ...(await vi.importActual("../../src/utils/soundManager")),
  playClickSound: vi.fn()
}));

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: async () => [] })
  );
  store.dispatch(
    setUser({ username: "tester", verified: true, banned: false })
  );
});

const page = (overrides = {}) => (
  <Provider store={store}>
    <MemoryRouter>
      <Knowledge
        lobbyId="lobby-1"
        currentQuestion={2}
        totalQuestions={3}
        knowledgeQuestion={{ question: "meme.jpg", difficulty: 1 }}
        optionSelected=""
        onOwnSelection={() => {}}
        inputsDisabled={false}
        renderActions={() => null}
        submitted={false}
        answerRevealed={false}
        playerStates={{ tester: { score: 0, answerHistory: {} } }}
        teamStates={undefined}
        profilePictures={{}}
        serverNow={new Date()}
        readyCountdown={{}}
        {...overrides}
      />
    </MemoryRouter>
  </Provider>
);

const answerBox = () => screen.getByRole("combobox", { name: "Your answer" });
const typeAnswer = (text) =>
  act(async () => {
    fireEvent.change(answerBox(), { target: { value: text } });
  });
const sentBody = () => JSON.parse(fetch.mock.calls.at(-1)[1].body);

describe("Knowledge answering", () => {
  it("sends the typed text on Enter, without the mouse", async () => {
    render(page());

    await typeAnswer("Doge");
    await act(async () => {
      fireEvent.keyDown(answerBox(), { key: "Enter" });
    });

    expect(sentBody()).toEqual({ round: 2, option: "Doge" });
  });

  it("sends a changed answer again once the first one was confirmed", async () => {
    render(page({ optionSelected: "Doge" }));
    expect(screen.getByText("Confirm")).toHaveClass("disabled");

    await typeAnswer("Dogecoin");
    expect(screen.getByText("Confirm")).not.toHaveClass("disabled");
    await act(async () => {
      fireEvent.click(screen.getByText("Confirm"));
    });

    expect(sentBody()).toEqual({ round: 2, option: "Dogecoin" });
  });

  it("locks the input once the round is revealed", () => {
    render(
      page({
        optionSelected: "Doge",
        answerRevealed: true,
        inputsDisabled: true
      })
    );

    expect(answerBox()).toBeDisabled();
    expect(answerBox()).toHaveValue("Doge");
  });
});

describe("Knowledge reveal colours", () => {
  const revealed = (verdict) =>
    page({
      optionSelected: "paris",
      answerRevealed: true,
      inputsDisabled: true,
      knowledgeQuestion: {
        question: "meme.jpg",
        difficulty: 1,
        correctOption: "Paris"
      },
      playerStates: {
        tester: {
          score: 0,
          selectedOption: "paris",
          answerHistory: { 2: verdict }
        }
      }
    });

  it("shows a differently-cased answer the server marked correct as correct", () => {
    const { container } = render(revealed("correct"));

    expect(container.querySelector(".speech-bubble").style.cssText).toContain(
      "var(--color-green)"
    );
    expect(answerBox()).toHaveClass("answer-correct");
  });

  it("shows an answer the server marked wrong as wrong", () => {
    const { container } = render(revealed("wrong"));

    expect(container.querySelector(".speech-bubble").style.cssText).toContain(
      "var(--color-red)"
    );
    expect(answerBox()).toHaveClass("answer-wrong");
  });
});

describe("Knowledge when an answer cannot be sent", () => {
  const confirm = async () => {
    await typeAnswer("Doge");
    await act(async () => {
      fireEvent.click(screen.getByText("Confirm"));
    });
  };

  it("tells the player why the server refused it", async () => {
    store.dispatch({ type: "error/clearError" });
    fetch.mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ message: "You are not in this lobby." })
    });
    render(page());

    await confirm();

    expect(store.getState().error).toMatchObject({
      errorMessage: "You are not in this lobby.",
      success: false
    });
  });

  it("tells the player when the server cannot be reached", async () => {
    store.dispatch({ type: "error/clearError" });
    fetch.mockRejectedValue(new TypeError("Failed to fetch"));
    render(page());

    await confirm();

    expect(store.getState().error.errorMessage).toBe(
      "Could not reach the server. Check your connection and try again."
    );
  });
});

describe("Knowledge question image", () => {
  const question = (url) => ({ question: url, difficulty: 1 });

  it("is described for assistive technology and sent without a referrer", () => {
    render(page());

    const image = screen.getByRole("img", { name: "Question image" });
    expect(image).toHaveAttribute("src", "meme.jpg");
    expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
  });

  it("is replaced by a notice when it does not load", () => {
    render(page());

    fireEvent.error(screen.getByRole("img", { name: "Question image" }));

    expect(screen.getByText("Image unavailable")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Question image" })).toBeNull();
  });

  it("is tried again for the next question", () => {
    const { rerender } = render(page());
    fireEvent.error(screen.getByRole("img", { name: "Question image" }));

    rerender(page({ knowledgeQuestion: question("next.jpg") }));

    expect(screen.getByRole("img", { name: "Question image" })).toHaveAttribute(
      "src",
      "next.jpg"
    );
    expect(screen.queryByText("Image unavailable")).toBeNull();
  });
});
