import { describe, expect, it } from "vitest";
import { scoreRound, scoreTeamRound } from "../game/rules.js";
import { shuffle } from "../game/shuffle.js";

describe("time beyond the base limit", () => {
  const limit = new Date("2030-01-01T00:00:00Z");
  const base = {
    format: "classic",
    number: 1,
    openedAt: limit,
    limitMs: 10000
  };
  const answerAfter = (seconds) => ({
    a: { option: 3, at: new Date(limit.getTime() + seconds * 1000) }
  });

  it("scores a solo or versus answer given in extra time as one given at the limit", () => {
    const scored = scoreRound(
      { a: { extraMs: 5000 } },
      answerAfter(14),
      { correctOption: 3 },
      base
    );
    // 100 * exp(-0.8 * (10 - 3) / 7) = 45 at 10 s.
    expect(scored.a.correctScore).toBe(45);
  });

  it("scores a team answered in extra time as one answered at the limit", () => {
    const { team } = scoreTeamRound(
      { a: {} },
      answerAfter(14),
      { correctOption: 3 },
      { ...base, now: new Date(limit.getTime() + 14000) },
      {}
    );
    expect(team.teamCorrectScore).toBe(45);
  });
});

describe("shuffle", () => {
  it("returns a copy and leaves its input alone", () => {
    const items = ["a", "b", "c"];
    const shuffled = shuffle(items, () => 0);
    expect(shuffled).toEqual(["b", "c", "a"]); // hand-run with every draw 0
    expect(items).toEqual(["a", "b", "c"]);
  });

  it("reaches every order of three items exactly once over every sequence of draws", () => {
    const orders = new Set();
    // The first draw picks one of 3 places, the second one of 2: 6 sequences for 6 orders.
    for (const first of [0, 1, 2]) {
      for (const second of [0, 1]) {
        const draws = [(first + 0.5) / 3, (second + 0.5) / 2];
        orders.add(shuffle(["a", "b", "c"], () => draws.shift()).join(""));
      }
    }
    expect([...orders].sort()).toEqual([
      "abc",
      "acb",
      "bac",
      "bca",
      "cab",
      "cba"
    ]);
  });
});
