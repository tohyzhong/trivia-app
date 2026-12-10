import { describe, expect, it } from "vitest";
import User from "../models/User.js";
import { isStaff } from "../utils/roles.js";
import { request } from "./helpers/testApp.js";
import { cookieNamed, createUser } from "./helpers/users.js";
import { sessionCookieName } from "../utils/session.js";

describe("isStaff", () => {
  it.each([
    ["admin", true],
    ["superadmin", true],
    ["user", false],
    ["", false],
    [null, false],
    [undefined, false],
    ["root", false],
    ["Admin", false]
  ])("answers %j: %s", (role, expected) => {
    expect(isStaff(role)).toBe(expected);
  });
});

describe("an account stored with an empty role", () => {
  it("is a plain user for the sign-in and for the session check alike: it gets a session that works, and no second factor step", async () => {
    const owner = await createUser();
    // A raw write: the schema enum refuses an empty role through Mongoose.
    await User.collection.updateOne(
      { _id: owner.user._id },
      { $set: { role: "" } }
    );

    const login = await request
      .post("/api/auth/login")
      .send({ username: owner.username, password: owner.password });

    expect(login.status).toBe(200);
    expect(login.body.mfa).toBeUndefined();
    const cookie = cookieNamed(login, sessionCookieName());
    expect(cookie).toBeDefined();
    const check = await request
      .get("/api/auth/verify-token")
      .set("Cookie", cookie);
    expect(check.status).toBe(200);
  });
});
