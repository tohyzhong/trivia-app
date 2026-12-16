import React from "react";
import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { setHintRevealed } from "../../src/redux/lobbySlice";
import { useHintedOptions } from "../../src/components/game/quiz/useHintedOptions";

const wrapper = ({ children }) => <Provider store={store}>{children}</Provider>;

describe("options ruled out by a hint", () => {
  it("lasts for the round it was bought in, not the next one", () => {
    const { result, rerender } = renderHook(
      ({ question }) => useHintedOptions(question),
      { wrapper, initialProps: { question: 1 } }
    );
    act(() => {
      store.dispatch(setHintRevealed([2, 4]));
    });
    expect(result.current).toEqual([2, 4]);

    rerender({ question: 2 });

    expect(result.current).toEqual([]);
  });
});
