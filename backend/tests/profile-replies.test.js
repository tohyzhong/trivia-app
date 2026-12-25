import { describe, expect, it } from "vitest";
import Friend from "../models/Friend.js";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

describe("GET /api/profile/:username friends", () => {
  it("lists ten of the mutual friends, each by id, name and picture", async () => {
    const player = await createUser({ username: "popular" });
    const mutual = Array.from({ length: 11 }, (_, i) => `mutual${i}`);
    for (const username of [...mutual, "oneway"])
      await createUser({ username });
    await Friend.insertMany([
      // First, so that it would be among the ten if one direction were enough.
      { from: "popular", to: "oneway" },
      ...mutual.flatMap((name) => [
        { from: "popular", to: name },
        { from: name, to: "popular" }
      ])
    ]);

    const res = await request
      .get("/api/profile/popular")
      .set("Cookie", player.cookie);

    expect(res.status).toBe(200);
    expect(res.body.friends).toHaveLength(10);
    for (const friend of res.body.friends) {
      expect(Object.keys(friend).sort()).toEqual([
        "_id",
        "profilePicture",
        "username"
      ]);
      expect(mutual).toContain(friend.username);
    }
  });
});

describe("POST /api/friends/:username/all", () => {
  it("lists friends and requests for an account that has no profile", async () => {
    const halfway = await createUser({ username: "halfway" });
    await createUser({ username: "pal", profile: { profilePicture: "p.jpg" } });
    await createUser({ username: "admirer" });
    await Profile.deleteOne({ username: "halfway" });
    await Friend.insertMany([
      { from: "halfway", to: "pal" },
      { from: "pal", to: "halfway" },
      { from: "admirer", to: "halfway" }
    ]);

    const res = await request
      .post("/api/friends/halfway/all")
      .set("Cookie", halfway.cookie)
      .send({ mutual: true, incoming: true });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      mutual: [{ username: "pal", profilePicture: "p.jpg" }],
      incoming: [{ username: "admirer", profilePicture: "" }],
      message: "Friends fetched."
    });
  });
});

describe("GET /api/profile/manage/:username", () => {
  it("answers staff with the account's moderation fields and picture alone", async () => {
    await createUser({
      username: "managed",
      chatBan: true,
      profile: { profilePicture: "managed.jpg" }
    });

    const res = await request
      .get("/api/profile/manage/managed")
      .set("Cookie", fixtures.admin.cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      username: "managed",
      role: "user",
      verified: true,
      chatBan: true,
      gameBan: false,
      profilePicture: "managed.jpg"
    });
  });
});

const view = async (username, cookie) =>
  request
    .get(`/api/profile/${username}`)
    .set("Cookie", cookie ?? (await createUser()).cookie);

const NO_MATCHES = {
  correctAnswer: 0,
  totalAnswer: 0,
  correctRate: "0.00%",
  wonMatches: 0,
  totalMatches: 0,
  winRate: "0.00%",
  score: "0"
};

describe("GET /api/profile/:username statistics", () => {
  it("shows zero totals for the format a player has never played", async () => {
    const totals = {
      correct: 3,
      total: 4,
      wonMatches: 1,
      totalMatches: 2,
      score: 1500
    };
    await createUser({
      username: "classic_only",
      profile: {
        leaderboardStats: { classic: { overall: { overall: totals } } }
      }
    });

    const res = await view("classic_only");

    expect(res.status).toBe(200);
    expect(res.body.classicStats).toEqual({
      correctAnswer: 3,
      totalAnswer: 4,
      correctRate: "75.00%",
      wonMatches: 1,
      totalMatches: 2,
      winRate: "50.00%",
      score: "1,500"
    });
    expect(res.body.knowledgeStats).toEqual(NO_MATCHES);
  });
});

describe("GET /api/profile/:username friend order", () => {
  it("lists the ten longest-standing mutual friends, oldest first", async () => {
    await createUser({ username: "veteran" });
    // Each account is younger than the one before it and sorts before it by name.
    const oldestFirst = [..."kjihgfedcba"].map((letter) => `pal_${letter}`);
    for (const username of oldestFirst) await createUser({ username });
    await Friend.insertMany(
      oldestFirst.flatMap((name) => [
        { from: "veteran", to: name },
        { from: name, to: "veteran" }
      ])
    );

    const res = await view("veteran");

    expect(res.status).toBe(200);
    expect(res.body.friends.map((f) => f.username)).toEqual(
      oldestFirst.slice(0, 10)
    );
  });
});

describe("a profile and an account that are not both stored", () => {
  it.each([
    ["a player", undefined],
    ["staff", fixtures.admin.cookie]
  ])(
    "shows %s a profile whose account is gone, with no account details",
    async (_, cookie) => {
      await createUser({ username: "departed" });
      await User.deleteOne({ username: "departed" });

      const res = await view("departed", cookie);

      expect(res.status).toBe(200);
      expect(res.body.username).toBe("departed");
      for (const field of ["email", "verified", "role", "chatBan", "gameBan"])
        expect(res.body).not.toHaveProperty(field);
    }
  );

  it("lets staff open an account that has no profile, to moderate it", async () => {
    await createUser({ username: "halfway" });
    await Profile.deleteOne({ username: "halfway" });

    const res = await request
      .get("/api/profile/manage/halfway")
      .set("Cookie", fixtures.admin.cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      username: "halfway",
      role: "user",
      verified: true,
      chatBan: false,
      gameBan: false
    });
  });
});
