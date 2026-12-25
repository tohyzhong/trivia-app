import { afterEach, describe, expect, it, vi } from "vitest";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { request } from "./helpers/testApp.js";

const account = {
  username: "newcomer",
  email: "newcomer@example.test",
  password: "a long enough passphrase"
};

const register = () =>
  request.post("/api/auth/register").timeout(5000).send(account);

afterEach(() => vi.restoreAllMocks());

describe("registration", () => {
  it("starts an account with no picture, no coins and no match history", async () => {
    expect((await register()).status).toBe(201);

    const profile = await Profile.findOne({
      username: account.username
    }).lean();
    expect(profile).toMatchObject({
      profilePicture: "",
      coins: { earned: 0, bought: 0 },
      matchHistory: []
    });
    expect(profile).not.toHaveProperty("currency");
  });

  it("answers a plain server error when the account cannot be stored", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(User, "create").mockRejectedValueOnce(new Error("db down"));

    const res = await register();

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Server error" });
  });
});
