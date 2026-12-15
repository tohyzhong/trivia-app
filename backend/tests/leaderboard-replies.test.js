import { afterEach, describe, expect, it, vi } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import User from "../models/User.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

const asPlayer = (path) =>
  request.get(path).set("Cookie", fixtures.basic.cookie);

afterEach(() => vi.restoreAllMocks());

describe("what the leaderboard answers when it cannot give a board", () => {
  it("answers 400 with a message for a category the question bank does not list", async () => {
    const res = await asPlayer(
      "/api/leaderboard/stats?gameFormat=classic&mode=overall&category=Nowhere"
    );

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: "Unknown category." });
  });

  it("answers 500 with an error when the categories cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(ClassicQuestion, "distinct").mockRejectedValue(
      new Error("read failed")
    );

    const res = await asPlayer("/api/leaderboard/categories");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to load categories" });
  });

  it("answers 500 with an error when the board cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(User, "distinct").mockRejectedValue(new Error("read failed"));

    const res = await asPlayer(
      "/api/leaderboard/stats?gameFormat=classic&mode=overall&category=overall"
    );

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to load stats" });
  });
});
