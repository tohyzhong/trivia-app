import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as rules from "../game/progression.js";
import vectors from "../scripts/fixtures/progression-vectors.json" with { type: "json" };

const dayXp = (match, matches) => {
  let xp = 0;
  for (let i = 0; i < matches; i++) {
    xp += rules.matchXp({ ...match, questionsToday: i * match.total });
  }
  return xp;
};

const call = (fn, args) => {
  if (fn === "day") return dayXp(...args);
  if (fn === "utcDay") return rules.utcDay(new Date(args[0]));
  return rules[fn](...args);
};

const expectClose = (actual, expected) => {
  if (typeof expected === "number") {
    expect(actual).toBeCloseTo(expected, 9);
  } else if (expected !== null && typeof expected === "object") {
    expect(Object.keys(actual).sort()).toEqual(Object.keys(expected).sort());
    for (const key of Object.keys(expected)) {
      expectClose(actual[key], expected[key]);
    }
  } else {
    expect(actual).toEqual(expected);
  }
};

const isRefusal = ({ expected }) => expected === "refused";

describe("progression vectors", () => {
  it.each(vectors.cases.filter((c) => !isRefusal(c)))(
    "$id $fn",
    ({ fn, args, expected }) => {
      expectClose(call(fn, args), expected);
    }
  );

  it.each(vectors.cases.filter(isRefusal))(
    "$id $fn is refused",
    ({ fn, args }) => {
      expect(() => call(fn, args)).toThrow(RangeError);
    }
  );

  it.each([NaN, Infinity])("applyXp refuses a gain of %s", (gain) => {
    expect(() => rules.applyXp({ level: 1, xp: 0, prestige: 0 }, gain)).toThrow(
      RangeError
    );
  });
});

// A match of 1 to 60 questions with any number answered and any number of those right.
const match = fc
  .record({
    total: fc.integer({ min: 1, max: 60 }),
    questionsToday: fc.integer({ min: 0, max: 600 }),
    prestige: fc.integer({ min: 0, max: 10 })
  })
  .chain((base) =>
    fc
      .integer({ min: 0, max: base.total })
      .chain((answered) =>
        fc
          .integer({ min: 0, max: answered })
          .map((correct) => ({ ...base, answered, correct }))
      )
  );

describe("match XP properties", () => {
  it("is never negative and never above the ceiling of an all-correct first match", () => {
    fc.assert(
      fc.property(match, (input) => {
        const xp = rules.matchXp(input);
        const ceiling =
          (7 * input.total + 50) * rules.xpMultiplier(input.prestige);
        expect(xp).toBeGreaterThanOrEqual(0);
        // slice weights may add up to one unit in the last place above 1
        expect(xp).toBeLessThanOrEqual(ceiling + 1e-9);
      })
    );
  });

  it("never falls when one more of the answers is correct", () => {
    fc.assert(
      fc.property(match, (input) => {
        fc.pre(input.correct < input.answered);
        expect(
          rules.matchXp({ ...input, correct: input.correct + 1 })
        ).toBeGreaterThanOrEqual(rules.matchXp(input));
      })
    );
  });

  it("is 0 when nothing was answered", () => {
    fc.assert(
      fc.property(match, (input) => {
        expect(rules.matchXp({ ...input, answered: 0, correct: 0 })).toBe(0);
      })
    );
  });
});

const allCorrectDay = (lengths) => {
  let questionsToday = 0;
  let xp = 0;
  for (const total of lengths) {
    xp += rules.matchXp({
      answered: total,
      total,
      correct: total,
      questionsToday,
      prestige: 0
    });
    questionsToday += total;
  }
  return xp;
};

const sum = (numbers) => numbers.reduce((total, n) => total + n, 0);

describe("splitting the same questions over matches", () => {
  it("pays the same however matches of whole tens are cut", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 5 }), {
          minLength: 1,
          maxLength: 10
        }),
        (tens) => {
          const lengths = tens.map((n) => 10 * n);
          expect(allCorrectDay(lengths)).toBeCloseTo(
            allCorrectDay([sum(lengths)]),
            9
          );
        }
      )
    );
  });

  it("never pays more for matches of odd lengths than each question's own place in the day", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 50 }), {
          minLength: 1,
          maxLength: 20
        }),
        (lengths) => {
          // 2 finish XP and 5 correct XP a question, at the rate of the ten it falls in
          let ceiling = 0;
          for (let q = 0; q < sum(lengths); q++) {
            ceiling += 7 * rules.dailyFactor(Math.floor(q / 10) + 1);
          }
          const firstMatchBonus = 50;
          expect(allCorrectDay(lengths) - firstMatchBonus).toBeLessThanOrEqual(
            ceiling + 1e-9
          );
        }
      )
    );
  });
});

const position = fc.integer({ min: 1, max: 200 });
const rank = fc.integer({ min: 1, max: 9 });

// A level and the XP left in it, below what that level costs.
const progress = fc
  .record({
    level: fc.integer({ min: 1, max: 400 }),
    prestige: fc.integer({ min: 0, max: 10 })
  })
  .chain((base) =>
    fc
      .integer({ min: 0, max: rules.levelCost(base.level) - 1 })
      .map((xp) => ({ ...base, xp }))
  );

describe("ladder properties", () => {
  it("never raises the daily factor later in the day, nor lets it below 0.2", () => {
    fc.assert(
      fc.property(position, (n) => {
        expect(rules.dailyFactor(n + 1)).toBeLessThanOrEqual(
          rules.dailyFactor(n)
        );
        expect(rules.dailyFactor(n)).toBeGreaterThanOrEqual(0.2);
      })
    );
  });

  it("raises the needed level and the multiplier with every prestige", () => {
    fc.assert(
      fc.property(rank, (k) => {
        expect(rules.prestigeLevel(k + 1)).toBeGreaterThan(
          rules.prestigeLevel(k)
        );
        expect(rules.xpMultiplier(k + 1)).toBeGreaterThan(
          rules.xpMultiplier(k)
        );
      })
    );
  });

  it("restarts from level 1 on prestige and only climbs by the XP carried over", () => {
    fc.assert(
      fc.property(progress, (state) => {
        const result = rules.prestige(state);
        fc.pre(result !== null);
        expect(result.state.prestige).toBe(state.prestige + 1);
        expect(result.state.level).toBeLessThan(state.level);
        if (state.xp < rules.levelCost(1)) {
          expect(result.state).toEqual({
            level: 1,
            xp: state.xp,
            prestige: state.prestige + 1
          });
        }
      })
    );
  });
});

describe("stored progress", () => {
  it("starts at level 1 with nothing counted for any day", () => {
    expect(rules.emptyProgress()).toEqual({
      level: 1,
      xp: 0,
      prestige: 0,
      day: null,
      questionsToday: 0,
      v: null
    });
  });

  // a result stored whole must not restart the day's count, which would pay more XP
  const day = { day: "2026-03-01", questionsToday: 40, v: 7 };

  it("keeps the day and its count when XP is added", () => {
    const stored = { level: 1, xp: 0, prestige: 0, ...day };
    expect(rules.applyXp(stored, 100).state).toEqual({
      level: 2,
      xp: 0,
      prestige: 0,
      ...day
    });
  });

  it("keeps the day and its count through a prestige", () => {
    const stored = { level: 50, xp: 0, prestige: 0, ...day };
    expect(rules.prestige(stored).state).toEqual({
      level: 1,
      xp: 0,
      prestige: 1,
      ...day
    });
  });
});

describe("the constants block", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("is frozen", () => {
    expect(Object.isFrozen(rules.PROGRESSION)).toBe(true);
  });

  it("alone sets the level costs and every prestige figure", async () => {
    vi.resetModules();
    vi.spyOn(Object, "freeze").mockImplementation((value) => value);
    const changed = await import("../game/progression.js");
    vi.restoreAllMocks();
    Object.assign(changed.PROGRESSION, {
      LEVEL_COST_BASE: 200,
      LEVEL_COST_STEP: 10,
      PRESTIGE_FIRST_LEVEL: 20,
      PRESTIGE_LEVEL_STEP: 5,
      MULTIPLIER_STEP: 1,
      MAX_PRESTIGE: 1,
      PRESTIGE_COINS: 7
    });

    expect(changed.levelCost(3)).toBe(220);
    expect(changed.prestigeLevel(3)).toBe(30);
    expect(changed.xpMultiplier(3)).toBe(4);
    expect(changed.dailyFactor(6)).toBe(0.85);
    expect(changed.utcDay(new Date("2026-03-01T12:00:00Z"))).toBe("2026-03-01");
    const unprestiged = {
      answered: 10,
      total: 10,
      correct: 6,
      questionsToday: 0,
      prestige: 0
    };
    expect(changed.matchXp(unprestiged)).toBe(100);
    const first = changed.prestige({ level: 20, xp: 0, prestige: 0 });
    expect(first.rewards.coins).toBe(7);
    expect(changed.prestige({ level: 100, xp: 0, prestige: 1 })).toBeNull();
  });
});
