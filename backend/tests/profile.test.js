import { beforeEach, describe, expect, it } from "vitest";
import Profile from "../models/Profile.js";
import Friend from "../models/Friend.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures, seedRoleUsers } from "./helpers/users.js";

let user;
let cookie;

beforeEach(async () => {
  // Main test user, a superadmin
  user = await createUser({ username: "testuser", role: "superadmin" });
  cookie = user.cookie;

  // Users for role-based access tests
  await seedRoleUsers();
});

describe("GET /api/profile/:username", () => {
  it("should return 401 if not authenticated", async () => {
    const res = await request.get("/api/profile/targetUser");
    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Not authenticated");
  });

  it("should return 404 if profile not found", async () => {
    const res = await request
      .get("/api/profile/nonexistentuser")
      .set("Cookie", cookie);

    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Profile not found");
  });

  it("should return full profile data if authenticated", async () => {
    const res = await request
      .get("/api/profile/superadmin_user")
      .set("Cookie", cookie);

    expect(res.status).toBe(200);
    const body = res.body;

    expect(body).toHaveProperty("username", "superadmin_user");
    expect(body).toHaveProperty("email", "superadmin@example.com");
    expect(body).toHaveProperty("verified", true);
    expect(body).toHaveProperty("role", "superadmin");
    expect(body).toHaveProperty("chatBan", false);
    expect(body).toHaveProperty("gameBan", false);
    expect(body).toHaveProperty("profilePicture", "test.jpg");
    expect(body).toHaveProperty("friends");
    expect(Array.isArray(body.friends)).toBe(true);
    expect(body).toHaveProperty("classicStats");
    expect(body.classicStats.correctAnswer).toBe(20);
    expect(body.classicStats.totalAnswer).toBe(50);
    expect(body.classicStats.correctRate).toBe("40.00%");
    expect(body.classicStats.winRate).toBe("50.00%");
    expect(body.classicStats.score).toBe("1,234");
    expect(body).toHaveProperty("knowledgeStats");
    expect(body.knowledgeStats.correctRate).toBe("50.00%");
    expect(body.knowledgeStats.score).toBe("567");
  });

  it("should leave the session cookie alone when the user views their own profile", async () => {
    const res = await request
      .get(`/api/profile/${user.username}`)
      .set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(
      res.headers["set-cookie"]?.some((c) => c.startsWith("token="))
    ).toBeFalsy();
  });

  describe("Check Friend Logic", () => {
    it.each([
      ["both sent requests", true, true, [true, true, true]],
      ["only the current user sent", true, false, [false, true, false]],
      ["no relationship", false, false, [false, false, false]]
    ])(
      "should show isFriend, requestSent and requestReceived if %s",
      async (
        _case,
        sent,
        received,
        [isFriend, requestSent, requestReceived]
      ) => {
        await Friend.deleteMany({});
        if (sent)
          await Friend.create({ from: user.username, to: "superadmin_user" });
        if (received)
          await Friend.create({ from: "superadmin_user", to: user.username });

        const res = await request
          .get("/api/profile/superadmin_user")
          .set("Cookie", cookie);

        expect(res.status).toBe(200);
        expect(res.body.friends.length).toBe(isFriend ? 1 : 0);
        expect(res.body).toMatchObject({
          isFriend,
          requestSent,
          requestReceived
        });
      }
    );
  });
});

describe("GET /api/profile/matchhistory/:username", () => {
  it("should reject unauthenticated requests with 401", async () => {
    const res = await request.get("/api/profile/matchhistory/admin_user");
    expect(res.status).toBe(401);
  });

  it("should return 404 if profile does not exist", async () => {
    const res = await request
      .get("/api/profile/matchhistory/nonexistentuser")
      .set("Cookie", fixtures.basic.cookie);

    expect(res.status).toBe(404);
    expect(res.body.message).toMatch(/Profile not found/);
  });

  it("should return match history for valid user", async () => {
    await Profile.create({
      username: "blerargh",
      matchHistory: [
        {
          type: "solo-knowledge",
          state: "solo",
          totalPlayed: 3,
          correctNumber: 3,
          date: {
            $date: "2025-07-18T17:19:11.976Z"
          },
          difficulty: 3,
          categoryStats: {
            Overall: {
              correct: 3,
              total: 3
            }
          },
          answerHistory: {
            1: "correct",
            2: "correct",
            3: "correct"
          },
          playerScoreSummary: {
            blerargh: {
              correct: 3,
              score: 290
            }
          },
          color: "solo",
          teamScore: 0,
          teamAnswerHistory: {}
        },
        {
          type: "coop-knowledge",
          state: "coop",
          totalPlayed: 3,
          correctNumber: 1,
          date: {
            $date: "2025-07-18T17:22:44.585Z"
          },
          difficulty: 3,
          categoryStats: {
            Overall: {
              correct: 1,
              total: 3
            }
          },
          answerHistory: {
            1: "wrong",
            2: "missing",
            3: "correct"
          },
          playerScoreSummary: {
            blerargh: {
              correct: 1,
              score: 0
            },
            blerargh2: {
              correct: 0,
              score: 0
            }
          },
          color: "solo",
          teamScore: 0,
          teamAnswerHistory: {
            1: [
              "wrong",
              {
                asdasdasd: ["blerargh"]
              }
            ],
            2: ["missing"],
            3: [
              "wrong",
              {
                "Disaster Girl": ["blerargh"]
              }
            ]
          }
        }
      ]
    });

    const res = await request
      .get("/api/profile/matchhistory/blerargh")
      .set("Cookie", fixtures.basic.cookie);

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/Successfully retrieved match history/);
    expect(Array.isArray(res.body.matchHistory)).toBe(true);
    expect(res.body.matchHistory.length).toBe(2);
    expect(res.body.matchHistory[0].type).toBe("coop-knowledge"); // check reversed order
  });

  it("should return empty array if match history is empty", async () => {
    await Profile.create({ username: "emptyuser", matchHistory: [] });

    const res = await request
      .get("/api/profile/matchhistory/emptyuser")
      .set("Cookie", fixtures.basic.cookie);

    expect(res.status).toBe(200);
    expect(res.body.matchHistory).toEqual([]);
  });
});

describe("POST /api/profile/report", () => {
  it("should return 401 for unauthenticated users", async () => {
    const res = await request.post("/api/profile/report").send({
      reported: "basic_user",
      source: "profile",
      reasons: ["Inappropriate Username"]
    });

    expect(res.status).toBe(401);
    expect(res.body.message).toMatch("Not authenticated");
  });

  it("should not allow a user to report themselves", async () => {
    const res = await request
      .post("/api/profile/report")
      .set("Cookie", fixtures.basic.cookie)
      .send({
        reported: "basic", // same as current user
        source: "profile",
        reasons: ["Inappropriate Username"]
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/cannot report yourself/i);
  });

  it("should return 404 when trying to report a non-existent user", async () => {
    const res = await request
      .post("/api/profile/report")
      .set("Cookie", fixtures.basic.cookie)
      .send({
        reported: "nonexistent_user",
        source: "profile",
        reasons: ["Inappropriate Username"]
      });

    expect(res.status).toBe(404);
    expect(res.body.message).toMatch(/user not found/i);
  });

  it("should allow reporting a user with valid reasons", async () => {
    const res = await request
      .post("/api/profile/report")
      .set("Cookie", fixtures.basic.cookie)
      .send({
        reported: "basic_user",
        source: "profile",
        reasons: ["Inappropriate Username"]
      });

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/report submitted successfully/i);

    const profile = await Profile.findOne({ username: "basic_user" });
    expect(profile?.reports?.basic).toEqual(
      expect.arrayContaining(["Inappropriate Username"])
    );
  });

  it.each([
    ["the same reasons", ["Inappropriate Username"]],
    ["a new reason", ["Spam"]]
  ])(
    "answers 409 to a second report with %s while one is open",
    async (_, reasons) => {
      await Profile.updateOne(
        { username: "basic_user" },
        { $set: { "reports.basic": ["Inappropriate Username"] } }
      );
      const res = await request
        .post("/api/profile/report")
        .set("Cookie", fixtures.basic.cookie)
        .send({ reported: "basic_user", source: "lobby", reasons });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/already have an open report/i);

      const stored = await Profile.findOne({ username: "basic_user" });
      expect(stored?.reports?.basic).toEqual(["Inappropriate Username"]);
    }
  );

  it("accepts a new report once the earlier ones were cleared", async () => {
    await Profile.updateOne(
      { username: "basic_user" },
      { $set: { "reports.basic": ["Inappropriate Username"] } }
    );
    await Profile.updateOne(
      { username: "basic_user" },
      { $set: { reports: {} } }
    );
    const res = await request
      .post("/api/profile/report")
      .set("Cookie", fixtures.basic.cookie)
      .send({ reported: "basic_user", source: "profile", reasons: ["Spam"] });

    expect(res.status).toBe(200);
    const stored = await Profile.findOne({ username: "basic_user" });
    expect(stored?.reports?.basic).toEqual(["Spam"]);
  });
});
