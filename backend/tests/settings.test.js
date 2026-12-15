import { beforeEach, describe, expect, it } from "vitest";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { concurrently } from "./helpers/concurrently.js";
import { createUser } from "./helpers/users.js";

let user;

beforeEach(async () => {
  user = await createUser({ username: "testuser" });
});

async function emailedChangePasswordToken() {
  const res = await request
    .post("/api/settings/change-password")
    .set("Cookie", user.cookie)
    .send({ username: user.username });
  expect(res.status).toBe(200);
  return tokenFromMail(mail.to(user.email)[0]);
}

describe("Settings", () => {
  describe("Update Profile Picture", () => {
    it("should successfully update profile picture", async () => {
      const newUrl = "https://i.imgur.com/testimage.png";

      const response = await request
        .post("/api/settings/update-profile-picture")
        .set("Cookie", user.cookie)
        .send({ username: user.username, profilePictureUrl: newUrl });

      expect(response.status).toBe(200);
      expect(response.body.message).toBe(
        "Profile picture updated successfully"
      );
      expect(response.body.profilePicture).toBe(newUrl);

      const updated = await Profile.findOne({ username: user.username });
      expect(updated.profilePicture).toBe(newUrl);
    });

    it("should return 401 if not authenticated", async () => {
      const response = await request
        .post("/api/settings/update-profile-picture")
        .send({
          username: user.username,
          profilePictureUrl: "unauthorised.png"
        });

      expect(response.status).toBe(401);
      expect(response.body.message).toMatch(/Not authenticated/i);
    });
  });

  describe("Change Password Flow", () => {
    it("should send change-password email and successfully change password", async () => {
      // Request password change
      const res = await request
        .post("/api/settings/change-password")
        .set("Cookie", user.cookie)
        .send({ username: user.username });

      expect(res.status).toBe(200);
      expect(res.body.message).toBe(
        "Verification email sent to change password"
      );

      const token = tokenFromMail(mail.to(user.email)[0]);

      // Use token to change the password
      const newPassword = "NewPassw0rd!!";
      const verifyRes = await request.post("/api/settings/verify-action").send({
        token,
        action: "change-password",
        newPassword
      });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.message).toBe("Password changed successfully");

      // Login with the new password
      const loginRes = await request.post("/api/auth/login").send({
        username: user.username,
        password: newPassword
      });

      expect(loginRes.status).toBe(200);
      expect(loginRes.headers["set-cookie"]).toBeDefined();
    });

    it("should report an error when the verification email cannot be delivered", async () => {
      mail.rejectNext();

      const res = await request
        .post("/api/settings/change-password")
        .set("Cookie", user.cookie)
        .send({ username: user.username });

      expect(res.status).toBe(500);
    });

    it("should reject reused token", async () => {
      const token = await emailedChangePasswordToken();
      const firstRes = await request.post("/api/settings/verify-action").send({
        token,
        action: "change-password",
        newPassword: "NewPassw0rd!!"
      });
      expect(firstRes.status).toBe(200);

      const reusedRes = await request.post("/api/settings/verify-action").send({
        token,
        action: "change-password",
        newPassword: "AnotherNewPassword1!"
      });

      expect(reusedRes.status).toBe(400);
      expect(reusedRes.body.error).toBe("This token has already been used.");
    });

    it("should reject reusing the same previous password", async () => {
      const token = await emailedChangePasswordToken();

      const verifyRes = await request.post("/api/settings/verify-action").send({
        token,
        action: "change-password",
        newPassword: user.password
      });

      expect(verifyRes.status).toBe(400);
      expect(verifyRes.body.errors[0].msg).toBe(
        "Your new password cannot be the same as your last 3 passwords."
      );
    });

    it.each([
      [
        "shorter than 8 characters",
        "Abc123",
        "Password must be at least 8 characters long."
      ],
      [
        "missing uppercase",
        "lowercase123",
        "Password must contain at least one uppercase letter."
      ],
      [
        "missing lowercase",
        "UPPERCASE123",
        "Password must contain at least one lowercase letter."
      ],
      [
        "missing number",
        "NoNumbersHere",
        "Password must contain at least one number."
      ]
    ])("should reject password %s", async (_rule, newPassword, message) => {
      const token = await emailedChangePasswordToken();

      const res = await request
        .post("/api/settings/verify-action")
        .send({ token, action: "change-password", newPassword });

      expect(res.status).toBe(400);
      expect(res.body.errors[0].msg).toBe(message);
    });
  });

  describe("Acting for another username", () => {
    it.each([
      ["update-profile-picture", { profilePictureUrl: "x.png" }],
      ["change-password", {}],
      ["change-email", { newEmail: "newemail@example.com" }],
      ["delete-account", {}]
    ])("%s answers 403 and sends no mail", async (route, extra) => {
      const other = await createUser();

      const res = await request
        .post(`/api/settings/${route}`)
        .set("Cookie", user.cookie)
        .send({ username: other.username, ...extra });

      expect(res.status).toBe(403);
      expect(res.body.message).toBe("Request Unauthorised.");
      expect(mail.sent).toHaveLength(0);
    });
  });

  describe("Mail delivery failure", () => {
    it.each([
      ["change-password", {}],
      ["change-email", { newEmail: "newemail@example.com" }],
      ["delete-account", {}]
    ])(
      "%s answers a generic 500 without the thrown error",
      async (route, extra) => {
        mail.rejectNext();

        const res = await request
          .post(`/api/settings/${route}`)
          .set("Cookie", user.cookie)
          .send({ username: user.username, ...extra });

        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: "Server error" });
      }
    );
  });

  describe("Change Email", () => {
    const newEmail = "newemail@example.com";

    const requestEmailChange = () =>
      request
        .post("/api/settings/change-email")
        .set("Cookie", user.cookie)
        .send({ username: user.username, newEmail });

    it("should send verification to new email and complete email change", async () => {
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

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.message).toBe("Email changed successfully");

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
        .send({ username: user.username });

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
      .send({ username: account.username });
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
