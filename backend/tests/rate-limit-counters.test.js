import { beforeEach, describe, expect, it } from "vitest";
import { DAY, HOUR, claim, hit, trackedKeys, unhit } from "../utils/limits.js";

// The limits below are exact numbers: a factor set in the shell would scale them.
beforeEach(() => {
  delete process.env.RATE_LIMIT_FACTOR;
});

describe("RATE_LIMIT_FACTOR", () => {
  // A variable left blank or set to zero must not shrink every limit to one.
  it.each(["", "0"])("leaves the limits alone when set to %j", (value) => {
    process.env.RATE_LIMIT_FACTOR = value;

    const results = [0, 1, 2, 3].map(() => hit("factor", 3, 1000, 0).allowed);

    expect(results).toEqual([true, true, true, false]);
  });
});

describe("unhit", () => {
  it("does nothing for a key that was never counted and never takes a counter below zero", () => {
    expect(() => unhit("never-counted")).not.toThrow();
    hit("k", 1, 1000, 0);
    unhit("k");
    unhit("k");

    // The counter is back at zero, not at minus one: one hit fits the limit of 1, a second does not.
    expect(hit("k", 1, 1000, 1).allowed).toBe(true);
    expect(hit("k", 1, 1000, 2).allowed).toBe(false);
  });
});

describe("claim", () => {
  it("counts a key repeated in the rules once per repeat, and counts nothing when it refuses", () => {
    const rules = [
      ["k", 2, 1000],
      ["k", 2, 1000],
      ["k", 2, 1000]
    ];

    const refused = claim(rules, 0);
    const twice = claim(rules.slice(0, 2), 0);

    expect(refused).toEqual({ allowed: false, retryAfter: 1 });
    expect(twice).toEqual({ allowed: true, retryAfter: 0 });
    expect(hit("k", 2, 1000, 0).allowed).toBe(false);
  });
});

describe("sweeping", () => {
  it("keeps a counter whose window is still open when the expired ones are dropped", () => {
    hit("live", 1, 120_000, 0);

    // 61 s in, the first sweep of the process runs: "live" has 59 s left.
    hit("other", 1, 1000, 61_000);

    expect(hit("live", 1, 120_000, 61_001).allowed).toBe(false);
  });

  it("drops a counter in the same millisecond its window ends", () => {
    hit("a", 1, 60_000, 0);

    // The first sweep runs exactly when the window of "a" ends.
    hit("b", 1, 1, 60_000);

    expect(trackedKeys()).toBe(1);
  });
});

describe("the hour and the day window", () => {
  // Explicit times: 1 h is 3 600 000 ms and 1 day is 86 400 000 ms.
  it.each([
    ["an hour", HOUR, 3_600_000],
    ["a day", DAY, 86_400_000]
  ])(
    "a counter for %s refuses until the whole window has passed",
    (_, windowMs, end) => {
      const rules = [["window", 1, windowMs]];

      expect(claim(rules, 0).allowed).toBe(true);
      expect(claim(rules, end - 1).allowed).toBe(false);
      expect(claim(rules, end).allowed).toBe(true);
    }
  );
});
