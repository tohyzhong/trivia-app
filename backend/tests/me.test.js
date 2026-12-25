import { describe, expect, it } from "vitest";
import User from "../models/User.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const me = (cookie) => {
  const call = request.get("/api/auth/me");
  return cookie ? call.set("Cookie", cookie) : call;
};

describe("who the caller is", () => {
  it("tells a visitor without a session cookie that they are a guest, and nothing else", async () => {
    const res = await me();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ guest: true });
  });

  it("gives a signed-in player the state of their account", async () => {
    const player = await createUser({ chatBan: true });

    const res = await me(player.cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      guest: false,
      username: player.username,
      email: player.email,
      verified: true,
      role: "user",
      chatBan: true,
      gameBan: false
    });
  });

  it.each([
    [
      "an unverified account",
      { verified: false },
      { verified: false, role: "user" }
    ],
    ["a staff account", { role: "admin" }, { verified: true, role: "admin" }]
  ])("reports the state of %s", async (_case, fields, expected) => {
    const player = await createUser(fields);

    const res = await me(player.cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      guest: false,
      username: player.username,
      email: player.email,
      chatBan: false,
      gameBan: false,
      ...expected
    });
  });

  it("sets no cookie for a guest and forbids storing the answer", async () => {
    const res = await me();

    expect(
      res.headers["set-cookie"]?.some((c) => c.startsWith("token="))
    ).toBeFalsy();
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it.each([
    [
      "the account has signed out everywhere",
      ({ id }) => User.updateOne({ _id: id }, { $inc: { tokenVersion: 1 } })
    ],
    ["the account is gone", ({ id }) => User.deleteOne({ _id: id })]
  ])("answers 401, not guest, once %s", async (_case, end) => {
    const player = await createUser();
    await end(player);

    const res = await me(player.cookie);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: "Not authenticated" });
  });
});
