import React from "react";
import { act, renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store";
import { setHintRevealed } from "../../src/redux/lobbySlice";
import { useKnowledgeAnswer } from "../../src/components/game/quiz/useKnowledgeAnswer";

const round = {
  currentQuestion: 1,
  optionSelected: "",
  inputsDisabled: false
};

const revealHint = (hint) =>
  act(() => {
    store.dispatch(setHintRevealed(hint));
  });

const open = () =>
  renderHook(
    (props) =>
      useKnowledgeAnswer({
        lobbyId: "abc123",
        onOwnSelection: () => {},
        ...props
      }),
    {
      initialProps: round,
      wrapper: ({ children }) => (
        <Provider store={store}>
          <MemoryRouter>{children}</MemoryRouter>
        </Provider>
      )
    }
  );

beforeEach(() => {
  store.dispatch(setHintRevealed([]));
});

describe("the answer box of a knowledge round", () => {
  it("is filled in by a hint, which also shows in the placeholder", () => {
    const { result } = open();

    revealHint("Dog");

    expect(result.current.answerInput).toBe("Dog");
    expect(result.current.placeholder).toBe("Dog...");
  });

  it("is filled in by a hint already revealed when it appears", () => {
    revealHint("Dog");

    const { result } = open();

    expect(result.current.answerInput).toBe("Dog");
    expect(result.current.placeholder).toBe("Dog...");
  });

  it("starts the next round with the stored answer and no hint", () => {
    const { result, rerender } = open();
    revealHint("Dog");

    rerender({ ...round, currentQuestion: 2 });

    expect(result.current.answerInput).toBe("");
    expect(result.current.placeholder).toBe("Meme Name");
    expect(store.getState().lobby.hintRevealed).toEqual([]);
  });

  it("keeps the typed text when the confirmed answer or the lock changes", () => {
    const { result, rerender } = open();
    revealHint("Dog");
    act(() => result.current.setAnswerInput("Doge"));

    rerender({ ...round, optionSelected: "Dog", inputsDisabled: true });
    rerender({ ...round, optionSelected: "Dog" });

    expect(result.current.answerInput).toBe("Doge");
  });

  it("does not fill in a hint that arrived while it was locked", () => {
    const { result, rerender } = open();
    rerender({ ...round, inputsDisabled: true });

    revealHint("Dog");
    rerender(round);

    expect(result.current.answerInput).toBe("");
    expect(result.current.placeholder).toBe("Meme Name");
  });

  it("keeps what the player typed when the server sends an empty hint", () => {
    const { result } = open();
    act(() => result.current.setAnswerInput("Doge"));

    revealHint("");

    expect(result.current.answerInput).toBe("Doge");
    expect(result.current.placeholder).toBe("Meme Name");
  });
});

describe("what the answer box lets a player send", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("does not take over the ruled-out options of a classic round as typed text", () => {
    revealHint([1, 3]);

    const { result } = open();

    expect(result.current.answerInput).toBe("");
    expect(result.current.placeholder).toBe("Meme Name");
  });

  it("offers no confirmation for a box emptied after an answer was confirmed", () => {
    const { result, rerender } = open();
    rerender({ ...round, optionSelected: "Dog" });

    act(() => result.current.setAnswerInput("  "));
    expect(result.current.canConfirm).toBe(false);

    act(() => result.current.setAnswerInput("Cat"));
    expect(result.current.canConfirm).toBe(true);
  });

  it("sends nothing from an empty box, and the text once there is some", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = open();

    await act(() => result.current.sendAnswer());
    expect(fetchMock).not.toHaveBeenCalled();

    act(() => result.current.setAnswerInput("Doge"));
    await act(() => result.current.sendAnswer());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      round: 1,
      option: "Doge"
    });
  });
});
