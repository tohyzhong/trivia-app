import { describe, expect, it } from "vitest";
import {
  PROGRESSION,
  applyXp,
  levelCost,
  matchXp,
  prestige
} from "../game/progression.js";
import fixture from "../scripts/fixtures/progression-replay.json" with { type: "json" };

// The fixture holds the recorded matches of a separate simulation and that simulation's own
// results for them. Every match has 10 questions, all answered.
const match = (correct, matchesBefore, run) =>
  matchXp({
    answered: 10,
    total: 10,
    correct,
    questionsToday: 10 * matchesBefore,
    prestige: run
  });

/**
 * Plays the recorded matches by the simulation's day rule: a day's XP is worked out at the
 * prestige held when the day starts, levelled once, and then spent on prestige.
 */
function replay({ matchesPerDay, correct }) {
  let state = { level: 1, xp: 0, prestige: 0 };
  let runCoins = 0;
  const prestigeDays = [];
  const levelCoinsPerRun = [];
  for (let day = 1; day * matchesPerDay <= correct.length; day++) {
    let xp = 0;
    correct
      .slice((day - 1) * matchesPerDay, day * matchesPerDay)
      .forEach((right, before) => {
        xp += match(right, before, state.prestige);
      });
    const levelled = applyXp(state, xp);
    state = levelled.state;
    runCoins += levelled.rewards.coins;
    for (let next = prestige(state); next; next = prestige(state)) {
      state = next.state;
      prestigeDays.push(day);
      // the prestige reward ends this run; the levels its carried XP climbs belong to the next
      levelCoinsPerRun.push(runCoins + PROGRESSION.PRESTIGE_COINS);
      runCoins = next.rewards.coins - PROGRESSION.PRESTIGE_COINS;
    }
  }
  return { prestigeDays, levelCoinsPerRun };
}

const { casual, regular, grinder } = fixture.profiles;
const replayed = {
  casual: replay(casual),
  regular: replay(regular),
  grinder: replay(grinder)
};

describe("replay of the recorded simulation", () => {
  it.each(Object.entries(fixture.profiles))(
    "gives the %s player the same prestige days and level-up coins",
    (name, { prestigeDays, levelCoinsPerRun }) => {
      expect(replayed[name]).toEqual({ prestigeDays, levelCoinsPerRun });
    }
  );
});

describe("pace bars on the recorded matches", () => {
  // level 50 is where the first prestige opens, and every replayed player takes it at once
  it("keeps a grinder more than five weeks from level 50", () => {
    expect(replayed.grinder.prestigeDays[0]).toBeGreaterThan(35);
  });

  it("lets a grinder reach level 50 at most twice as fast as a regular player", () => {
    const [grinderDay] = replayed.grinder.prestigeDays;
    const [regularDay] = replayed.regular.prestigeDays;
    expect(regularDay / grinderDay).toBeLessThanOrEqual(2);
  });

  it("pays a typical match at the daily floor at least 1% of level 30", () => {
    const { typicalXp, shareOfLevel30 } = fixture.floorMatch;
    // 20 for finishing and 5 per right answer; the 21st match of a day is well past the floor
    const xp = match((typicalXp - 20) / 5, 20, 0);
    expect(xp).toBeGreaterThanOrEqual(0.01 * levelCost(30));
    expect(xp / levelCost(30)).toBeCloseTo(shareOfLevel30, 9);
  });
});
