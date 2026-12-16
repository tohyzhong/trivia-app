import { beforeEach, describe, expect, it } from "vitest";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { concurrently } from "./helpers/concurrently.js";
import { DEFAULT_PASSWORD, createUser } from "./helpers/users.js";

let user;

beforeEach(async () => {
  user = await createUser({ username: "testuser" });
});

describe("Settings", () => {
  describe("Change Email", () => {
    const newEmail = "newemail@example.com";

    const requestEmailChange = () =>
      request
        .post("/api/settings/change-email")
        .set("Cookie", user.cookie)
        .send({
          username: user.username,
          newEmail,
          currentPassword: DEFAULT_PASSWORD
        });

    it("should send verification to new email and complete email change", async () => {
      const res = await requestEmailChange();

      expect(res.status).toBe(200);
      expect(res.body.message).toBe(
        "Verification email sent to the new email for change"
      );

      const token = tokenFromMail(mail.to(newEmail)[0]);
      // Nothing has changed yet, so the old address is not told that it has.
      expect(mail.to(user.email)).toHaveLength(0);

      const verifyRes = await request
        .post("/api/settings/verify-action")
        .set("Cookie", user.cookie)
        .send({ token, action: "change-email" });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.message).toBe("Email changed successfully");
      expect(mail.to(user.email)).toHaveLength(1);

      const updatedUser = await User.findOne({ username: user.username });
      expect(updatedUser.email).toBe(newEmail);
    });

    it("fail to change to email in use", async () => {
      await createUser({ email: newEmail });
      const res = await requestEmailChange();

      expect(res.status).toBe(200);
      expect(res.body.message).toBe(
        "Verification email sent to the new email for change"
      );

      const token = tokenFromMail(mail.to(newEmail)[0]);

      const verifyRes = await request
        .post("/api/settings/verify-action")
        .set("Cookie", user.cookie)
        .send({ token, action: "change-email" });

      expect(verifyRes.status).toBe(400);
      expect(verifyRes.body.error).toBe("Email is already in use");

      const updatedUser = await User.findOne({ username: user.username });
      expect(updatedUser.email).toBe(user.email);
    });
  });

  describe("Delete Account", () => {
    it("should send verification email and delete user using token", async () => {
      const res = await request
        .post("/api/settings/delete-account")
        .set("Cookie", user.cookie)
        .send({ username: user.username, currentPassword: DEFAULT_PASSWORD });

      expect(res.status).toBe(200);
      expect(res.body.message).toBe(
        "Verification email sent to confirm account deletion"
      );

      const token = tokenFromMail(mail.to(user.email)[0]);

      const res2 = await request.post("/api/settings/verify-action").send({
        token,
        action: "delete-account"
      });

      expect(res2.status).toBe(200);
      expect(res2.body.message).toBe("Account deleted successfully");

      const deletedUser = await User.findOne({ username: user.username });
      const deletedProfile = await Profile.findOne({ username: user.username });
      expect(deletedUser).toBeNull();
      expect(deletedProfile).toBeNull();
    });
  });
});

describe("Delete Account of a superadmin", () => {
  const confirmDeletion = async (account) => {
    await request
      .post("/api/settings/delete-account")
      .set("Cookie", account.cookie)
      .send({ username: account.username, currentPassword: DEFAULT_PASSWORD });
    const token = tokenFromMail(mail.to(account.email).at(-1));
    return () =>
      request
        .post("/api/settings/verify-action")
        .send({ token, action: "delete-account" });
  };
  const superadmins = () => User.countDocuments({ role: "superadmin" });

  // The suite's seeded superadmin would hide whether the rule counts the others.
  beforeEach(() => User.deleteMany({ role: "superadmin" }));

  it("is refused for the only superadmin, who keeps the account and the link", async () => {
    const only = await createUser({ role: "superadmin" });
    const confirm = await confirmDeletion(only);

    const res = await confirm();

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("The last superadmin cannot be deleted");
    expect(await superadmins()).toBe(1);
    expect(await Profile.countDocuments({ username: only.username })).toBe(1);
    expect((await confirm()).status).toBe(409);
  });

  it("goes through while another superadmin remains", async () => {
    const leaving = await createUser({ role: "superadmin" });
    await createUser({ role: "superadmin" });

    const res = await (await confirmDeletion(leaving))();

    expect(res.status).toBe(200);
    expect(await superadmins()).toBe(1);
  });

  it("leaves one superadmin when the last two delete at the same time", async () => {
    const first = await confirmDeletion(
      await createUser({ role: "superadmin" })
    );
    const second = await confirmDeletion(
      await createUser({ role: "superadmin" })
    );

    const results = await concurrently(2, (index) =>
      index === 0 ? first() : second()
    );

    const deleted = results.filter((res) => res.status === 200).length;
    expect(results.map((res) => res.status).sort()).toEqual(
      deleted === 1 ? [200, 409] : [409, 409]
    );
    expect(await superadmins()).toBe(2 - deleted);
    expect(await superadmins()).toBeGreaterThanOrEqual(1);
  });
});
