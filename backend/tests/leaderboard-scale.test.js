import { beforeEach, describe, expect, test } from "vitest";
import Friend from "../models/Friend.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";
import { leaderboardQuery } from "../routes/leaderboard.js";

const PROFILES = 20000;
const MAX_RESPONSE_BYTES = 100 * 1024;

const stages = (plan) => JSON.stringify(plan);

describe("leaderboard with 20,000 profiles", () => {
  let cookie;

  // Every test starts from an empty database, so each one gets its own 20,000 profiles.
  beforeEach(async () => {
    ({ cookie } = await createUser());
    await Profile.insertMany(
      Array.from({ length: PROFILES }, (_, i) => ({
        username: `bulk${i}`,
        profilePicture: `https://img.example.test/avatars/${i}.jpg`,
        leaderboardStats: {
          classic: {
            solo: {
              overall: {
                correct: i % 500,
                total: (i % 500) + 10,
                wonMatches: i % 50,
                totalMatches: (i % 50) + 5,
                score: i * 7
              }
            }
          }
        }
      })),
      { ordered: false }
    );
  }, 120000);

  test("answers with the top players in under 100 KB", async () => {
    const res = await request
      .get("/api/leaderboard/stats")
      .query({ gameFormat: "classic", mode: "solo", category: "overall" })
      .set("Cookie", cookie);

    expect(res.status).toBe(200);
    // 40 profiles hold each value, so the 100th place is tied with 20 more (values 499, 498, 497).
    expect(res.body).toHaveLength(120);
    expect(Buffer.byteLength(JSON.stringify(res.body))).toBeLessThan(
      MAX_RESPONSE_BYTES
    );
    expect(res.body[0].correctAnswer).toBe(499);
  });

  test("reads the sort path through an index, without sorting in memory", async () => {
    const boards = [
      ["overall", "correct"],
      ["Community", "total"],
      ["Some category", "correct"],
      ["overall", "wonMatches"],
      ["overall", "score"]
    ];
    for (const [category, sort] of boards) {
      const plan = await leaderboardQuery({
        gameFormat: "classic",
        mode: "solo",
        category,
        sort,
        banned: ["someone"]
      }).explain("queryPlanner");

      expect(stages(plan.queryPlanner.winningPlan)).toContain("IXSCAN");
      expect(stages(plan.queryPlanner.winningPlan)).not.toContain("COLLSCAN");
      expect(stages(plan.queryPlanner.winningPlan)).not.toContain('"SORT"');
    }
  });
});

describe("indexes for lookups by member", () => {
  test("a lookup of the banned players uses an index", async () => {
    await createUser({ gameBan: true });

    const plan = await User.find({ gameBan: true }).explain("queryPlanner");

    expect(stages(plan.queryPlanner.winningPlan)).toContain("IXSCAN");
  });

  test("a friend lookup by recipient uses an index", async () => {
    const plan = await Friend.find({ to: "someone" }).explain("queryPlanner");

    expect(stages(plan.queryPlanner.winningPlan)).toContain("IXSCAN");
  });

  test("a lobby lookup by member name uses an index", async () => {
    const plan = await Lobby.collection
      .find({ "players.someone": { $exists: true } })
      .explain("queryPlanner");

    expect(stages(plan.queryPlanner.winningPlan)).toContain("IXSCAN");
    expect(stages(plan.queryPlanner.winningPlan)).not.toContain("COLLSCAN");
  });
});
