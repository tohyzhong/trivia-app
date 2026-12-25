import { beforeEach, describe, expect, test, vi } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import Profile from "../models/Profile.js";
import { request } from "./helpers/testApp.js";
import { createUser, seedRoleUsers, fixtures } from "./helpers/users.js";

beforeEach(async () => {
  await seedRoleUsers();
  await ClassicQuestion.insertMany([
    {
      question: "What is 2+2?",
      options: ["1", "2", "3", "4"],
      correctOption: 4,
      explanation: "2+2=4",
      category: "Math",
      difficulty: 1
    },
    {
      question: "What is the capital of France?",
      options: ["1", "2", "3", "Paris"],
      correctOption: 4,
      explanation: "Paris is in France",
      category: "Geography"
    }
  ]);
});

describe("GET /api/leaderboard/categories", () => {
  test("Returns distinct categories", async () => {
    const res = await request
      .get("/api/leaderboard/categories")
      .set("Cookie", fixtures.superadmin.cookie);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toContain("Math");
    expect(res.body).toContain("Geography");
  });

  test("Fails if unauthenticated", async () => {
    const res = await request.get("/api/leaderboard/categories");
    expect(res.status).toBe(401);
  });
});

describe("GET /api/leaderboard/stats", () => {
  test("Returns stats for classic/overall/overall", async () => {
    const res = await request
      .get(
        "/api/leaderboard/stats?gameFormat=classic&mode=overall&category=overall"
      )
      .set("Cookie", fixtures.superadmin.cookie);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);

    const superadminStats = res.body.find(
      (u) => u.username === "superadmin_user"
    );
    expect(superadminStats).toMatchObject({
      username: "superadmin_user",
      profilePicture: "test.jpg",
      correctAnswer: 20,
      totalAnswer: 50,
      wonMatches: 5,
      totalMatches: 10,
      score: 1234
    });
  });

  test("Returns stats for knowledge/overall/overall", async () => {
    const res = await request
      .get(
        "/api/leaderboard/stats?gameFormat=knowledge&mode=overall&category=overall"
      )
      .set("Cookie", fixtures.superadmin.cookie);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);

    const superadminStats = res.body.find(
      (u) => u.username === "superadmin_user"
    );
    expect(superadminStats).toMatchObject({
      username: "superadmin_user",
      profilePicture: "test.jpg",
      correctAnswer: 10,
      totalAnswer: 20,
      wonMatches: 2,
      totalMatches: 4,
      score: 567
    });
  });

  test("Fails if unauthenticated", async () => {
    const res = await request.get(
      "/api/leaderboard/stats?gameFormat=classic&mode=solo&category=Math"
    );
    expect(res.status).toBe(401);
  });
});

const statsFor = (query, cookie = fixtures.basic.cookie) =>
  request.get("/api/leaderboard/stats").query(query).set("Cookie", cookie);

const mathStats = (correct, total = correct) => ({
  classic: { solo: { Math: { correct, total } } }
});

const classicSolo = {
  gameFormat: "classic",
  mode: "solo",
  category: "Math"
};

describe("GET /api/leaderboard/categories", () => {
  test("Leaves out the category of a rejected question", async () => {
    await ClassicQuestion.create({
      question: "Rejected?",
      options: ["1", "2", "3", "4"],
      correctOption: 1,
      explanation: "No.",
      category: "Rejected topic",
      approved: false
    });

    const res = await request
      .get("/api/leaderboard/categories")
      .set("Cookie", fixtures.basic.cookie);

    expect(res.body).toContain("Math");
    expect(res.body).not.toContain("Rejected topic");
  });
});

describe("GET /api/leaderboard/stats parameters", () => {
  test.each([
    ["gameFormat", { gameFormat: "bogus" }],
    ["mode", { mode: "bogus" }],
    ["category", { category: "No such category" }],
    [
      "category in a format that has only overall and Community",
      {
        gameFormat: "knowledge",
        category: "Math"
      }
    ],
    ["category with a path separator", { category: "Math.correct" }],
    ["category sent as an operator object", { "category[$ne]": "x" }],
    ["a repeated category", { category: ["Math", "Geography"] }],
    ["an unknown parameter", { extra: "1" }]
  ])("Answers 400 for a bad %s", async (_name, change) => {
    const res = await statsFor({ ...classicSolo, ...change });

    expect(res.status).toBe(400);
    expect(res.body.err).toBeUndefined();
  });

  test("Finds a category whose name holds an ampersand when it is encoded", async () => {
    await ClassicQuestion.create({
      question: "What does LOL mean?",
      options: ["1", "2", "3", "4"],
      correctOption: 1,
      explanation: "Laughing.",
      category: "Slang & Acronyms",
      approved: true
    });
    await createUser({
      username: "slanger",
      profile: {
        leaderboardStats: {
          classic: { solo: { "Slang & Acronyms": { correct: 5, total: 6 } } }
        }
      }
    });

    const res = await statsFor({
      ...classicSolo,
      category: "Slang & Acronyms"
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        username: "slanger",
        profilePicture: "",
        level: 1,
        prestige: 0,
        equipped: {},
        correctAnswer: 5,
        totalAnswer: 6,
        rank: 1
      }
    ]);
  });

  test("Lists a category whose name holds a dollar sign inside it", async () => {
    await ClassicQuestion.create({
      question: "Price?",
      options: ["1", "2", "3", "4"],
      correctOption: 1,
      explanation: "Cash.",
      category: "Cash$Money",
      approved: true
    });

    const res = await statsFor({ ...classicSolo, category: "Cash$Money" });

    expect(res.status).toBe(200);
  });

  test("Answers 400 for a statistic it does not rank by", async () => {
    const res = await statsFor({ ...classicSolo, sort: "currency" });

    expect(res.status).toBe(400);
  });
});

describe("GET /api/leaderboard/stats ranking", () => {
  test("Lists players with the most correct answers first and leaves out players with none", async () => {
    await createUser({
      username: "midplayer",
      profile: { leaderboardStats: mathStats(5) }
    });
    await createUser({
      username: "topplayer",
      profile: { leaderboardStats: mathStats(9) }
    });
    await createUser({
      username: "idleplayer",
      profile: { leaderboardStats: mathStats(0, 3) }
    });

    const res = await statsFor(classicSolo);

    expect(res.body.map((row) => row.username)).toEqual([
      "topplayer",
      "midplayer"
    ]);
  });

  test("Leaves out a player whose game is banned, however high the score", async () => {
    await createUser({
      username: "cheater",
      gameBan: true,
      profile: { leaderboardStats: mathStats(99) }
    });
    await createUser({
      username: "honest",
      profile: { leaderboardStats: mathStats(1) }
    });

    const res = await statsFor(classicSolo);

    expect(res.body.map((row) => row.username)).toEqual(["honest"]);
  });

  test("Answers with the 100 best players at most", async () => {
    await Profile.insertMany(
      Array.from({ length: 120 }, (_, i) => ({
        username: `bulk${String(i).padStart(3, "0")}`,
        leaderboardStats: mathStats(i + 1)
      }))
    );

    const res = await statsFor(classicSolo);

    expect(res.body).toHaveLength(100);
    expect(res.body[0].correctAnswer).toBe(120);
    expect(res.body[99].correctAnswer).toBe(21);
  });
});

describe("GET /api/leaderboard/stats ties", () => {
  test("Gives players with the same count the same rank and the next count the next rank", async () => {
    await createUser({
      username: "tiea",
      profile: { leaderboardStats: mathStats(5) }
    });
    await createUser({
      username: "tieb",
      profile: { leaderboardStats: mathStats(5) }
    });
    await createUser({
      username: "third",
      profile: { leaderboardStats: mathStats(3) }
    });

    const res = await statsFor(classicSolo);

    expect(
      Object.fromEntries(res.body.map((row) => [row.username, row.rank]))
    ).toEqual({ tiea: 1, tieb: 1, third: 2 });
  });

  test("Answers every player tied at the cut, not an arbitrary 100 of them", async () => {
    await Profile.insertMany(
      Array.from({ length: 101 }, (_, i) => ({
        username: `tied${i}`,
        leaderboardStats: mathStats(7)
      }))
    );

    const res = await statsFor(classicSolo);

    expect(res.body).toHaveLength(101);
    expect(new Set(res.body.map((row) => row.rank))).toEqual(new Set([1]));
  });
});

describe("GET /api/leaderboard/stats by another statistic", () => {
  const overallStats = (correct, wonMatches) => ({
    classic: {
      solo: {
        overall: { correct, total: correct, wonMatches, totalMatches: 9 }
      }
    }
  });

  test("Ranks by the asked statistic, including a player outside the top 100 by correct answers", async () => {
    await Profile.insertMany(
      Array.from({ length: 120 }, (_, i) => ({
        username: `bulk${String(i).padStart(3, "0")}`,
        leaderboardStats: overallStats(i + 2, 1)
      }))
    );
    await createUser({
      username: "winner",
      profile: { leaderboardStats: overallStats(1, 50) }
    });

    const res = await statsFor({
      gameFormat: "classic",
      mode: "solo",
      category: "overall",
      sort: "wonMatches"
    });

    expect(res.body[0]).toMatchObject({
      username: "winner",
      wonMatches: 50,
      rank: 1
    });
    expect(res.body[1].rank).toBe(2);
    expect(res.body).toHaveLength(121);
    // 121 profiles and a hashed login take longer than the default limit on a loaded machine.
  }, 20_000);
});

describe("categories of the question bank", () => {
  test("Are read once for calls within the cache window", async () => {
    const lookups = vi.spyOn(ClassicQuestion, "distinct");

    await statsFor(classicSolo);
    await statsFor(classicSolo);
    await request
      .get("/api/leaderboard/categories")
      .set("Cookie", fixtures.basic.cookie);

    expect(lookups).toHaveBeenCalledTimes(1);
    lookups.mockRestore();
  });

  test("Leave out a name that no statistic can be stored under", async () => {
    await ClassicQuestion.create({
      question: "Dotted?",
      options: ["1", "2", "3", "4"],
      correctOption: 1,
      explanation: "No.",
      category: "Dotted.name",
      approved: true
    });

    const res = await request
      .get("/api/leaderboard/categories")
      .set("Cookie", fixtures.basic.cookie);

    expect(res.body).toContain("Math");
    expect(res.body).not.toContain("Dotted.name");
  });
});
