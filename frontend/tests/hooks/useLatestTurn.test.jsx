import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useLatestTurn } from "../../src/hooks/useLatestTurn";

describe("useLatestTurn", () => {
  it("says a turn is the latest until another one starts", () => {
    const { result } = renderHook(() => useLatestTurn());

    const first = result.current();
    expect(first()).toBe(true);
    const second = result.current();

    expect(first()).toBe(false);
    expect(second()).toBe(true);
  });

  it("keeps one starter and its turns across renders", () => {
    const { result, rerender } = renderHook(() => useLatestTurn());
    const startTurn = result.current;
    const turn = startTurn();

    rerender();

    expect(result.current).toBe(startTurn);
    expect(turn()).toBe(true);
  });
});
