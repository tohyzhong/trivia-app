import { describe, expect, it } from "vitest";
import Profile from "../models/Profile.js";
import {
  mergeOverallStats,
  planMerge
} from "../scripts/merge-overall-stats.js";
import { createUser } from "./helpers/users.js";

const stored = (username) => Profile.collection.findOne({ username });

async function profileWithLegacyBuckets() {
  await createUser({
    username: "legacy",
    profile: {
      leaderboardStats: {
        classic: { solo: { General: { correct: 4, total: 5 } } },
        knowledge: {
          // Counted under both names: the two hold the same answers.
          solo: {
            Overall: { correct: 2, total: 6 },
            overall: {
              correct: 2,
              total: 6,
              score: 100,
              totalMatches: 0,
              wonMatches: 0
            }
          },
          // Only the legacy bucket exists.
          versus: { Overall: { correct: 1, total: 3 } },
          // A newer settlement has already counted past the legacy numbers.
          coop: {
            Overall: { correct: 1, total: 3 },
            overall: { correct: 5, total: 9, score: 40 }
          }
        }
      }
    }
  });
  await createUser({ username: "current" });
}

describe("merge-overall-stats", () => {
  it("moves Overall into overall without adding the two together", async () => {
    await profileWithLegacyBuckets();
    const scanned = await Profile.collection.countDocuments();

    const result = await mergeOverallStats();

    expect(result).toEqual({ scanned, merged: 1 });
    const { classic, knowledge } = (await stored("legacy")).leaderboardStats;
    expect(knowledge.solo).toEqual({
      overall: {
        correct: 2,
        total: 6,
        score: 100,
        totalMatches: 0,
        wonMatches: 0
      }
    });
    expect(knowledge.versus).toEqual({ overall: { correct: 1, total: 3 } });
    expect(knowledge.coop).toEqual({
      overall: { correct: 5, total: 9, score: 40 }
    });
    expect(classic.solo).toEqual({ General: { correct: 4, total: 5 } });
  });

  it("changes nothing when run again", async () => {
    await profileWithLegacyBuckets();
    await mergeOverallStats();
    const once = await stored("legacy");

    const again = await mergeOverallStats();

    expect(again.merged).toBe(0);
    expect(await stored("legacy")).toEqual(once);
  });

  it("only reports what it would merge on a dry run", async () => {
    await profileWithLegacyBuckets();
    const before = await stored("legacy");

    const result = await mergeOverallStats({ dryRun: true });

    expect(result.merged).toBe(1);
    expect(await stored("legacy")).toEqual(before);
  });

  it("ignores a legacy counter that is not a number", () => {
    expect(
      planMerge({
        knowledge: { solo: { Overall: { correct: "bad", total: 2 } } }
      })
    ).toEqual({
      $max: { "leaderboardStats.knowledge.solo.overall.total": 2 },
      $unset: { "leaderboardStats.knowledge.solo.Overall": "" }
    });
  });
});
