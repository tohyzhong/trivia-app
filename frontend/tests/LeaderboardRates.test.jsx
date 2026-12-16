import React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";
import store from "../src/redux/store";
import { useRankedRows } from "../src/components/leaderboard/subcomponents/useRankedRows";

const ROWS = [
  {
    username: "amy",
    correctAnswer: 1,
    totalAnswer: 3,
    wonMatches: 2,
    totalMatches: 8
  },
  {
    username: "ben",
    correctAnswer: 0,
    totalAnswer: 0,
    wonMatches: 0,
    totalMatches: 0
  }
];

const ratesOn = async (category) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ROWS }))
  );
  const { result } = renderHook(
    () =>
      useRankedRows({
        gameFormat: "classic",
        mode: "Solo",
        category,
        sort: "correct"
      }),
    { wrapper: ({ children }) => <Provider store={store}>{children}</Provider> }
  );
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result.current.rowData.map(({ correctRate, winRate }) => ({
    correctRate,
    winRate
  }));
};

afterEach(() => vi.unstubAllGlobals());

describe("the rates of a leaderboard", () => {
  // -1 marks a player with nothing to divide by.
  it.each(["Overall", "Community"])(
    "are percentages to two places on the %s board, matches included",
    async (category) => {
      expect(await ratesOn(category)).toEqual([
        { correctRate: 33.33, winRate: 25 },
        { correctRate: -1, winRate: -1 }
      ]);
    }
  );
});
