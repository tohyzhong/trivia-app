import { describe, expect, it } from "vitest";
import { answerScore } from "../game/scoring.js";

describe("answerScore with a 30 second time limit", () => {
  it.each([
    ["at the start", 0, 100],
    ["at the end of the full-score window", 3, 100],
    ["halfway through the rest of the time", 16.5, 67],
    ["at the time limit", 30, 45],
    ["within the grace after the time limit", 34, 40],
    ["after the grace", 35.1, 0]
  ])("scores %s", (_when, elapsed, points) => {
    expect(answerScore(elapsed, 30, false)).toBe(points);
  });

  it("doubles the score with Double Points, and a zero stays zero", () => {
    expect(answerScore(16.5, 30, true)).toBe(134);
    expect(answerScore(36, 30, true)).toBe(0);
  });
});
