import { beforeEach, describe, expect, it } from "vitest";
import User from "../models/User.js";
import {
  signBoundLink,
  userOfPasswordLink,
  verifyLink
} from "../utils/links.js";
import { createUser } from "./helpers/users.js";

const NEW_EMAIL = "fresh@example.test";

let user;

beforeEach(async () => {
  user = await createUser({ username: "linkuser" });
});

describe("signBoundLink", () => {
  it("binds a link to the password tail and the address of the account, with its extra claims, and finds the account only while both hold", async () => {
    const token = signBoundLink("change-email", user.user, "1h", {
      newEmail: NEW_EMAIL
    });
    const claims = verifyLink(token, "change-email");

    expect(claims).toMatchObject({
      sub: user.id,
      ph: user.user.password.slice(-12),
      email: user.email,
      newEmail: NEW_EMAIL
    });
    expect(String((await userOfPasswordLink(claims))._id)).toBe(user.id);

    await User.updateOne({ _id: user.id }, { password: "x".repeat(60) });
    expect(await userOfPasswordLink(claims)).toBeNull();
  });

  it("answers the fields a caller selects besides the default ones", async () => {
    await User.updateOne({ _id: user.id }, { "mfa.enabled": true });
    const claims = verifyLink(
      signBoundLink("mfa-enrol", user.user, "30m"),
      "mfa-enrol"
    );

    expect((await userOfPasswordLink(claims)).mfa).toBeUndefined();
    expect((await userOfPasswordLink(claims, "+mfa")).mfa.enabled).toBe(true);
  });
});
