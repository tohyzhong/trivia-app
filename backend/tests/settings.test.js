import { beforeEach, describe, expect, it } from "vitest";
import Profile from "../models/Profile.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { DEFAULT_PASSWORD, createUser } from "./helpers/users.js";

let user;

beforeEach(async () => {
  user = await createUser({ username: "testuser" });
});

async function emailedChangePasswordToken() {
  const res = await request
    .post("/api/settings/change-password")
    .set("Cookie", user.cookie)
    .send({ username: user.username, currentPassword: DEFAULT_PASSWORD });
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
        .send({ username: user.username, currentPassword: DEFAULT_PASSWORD });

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
        .send({ username: user.username, currentPassword: DEFAULT_PASSWORD });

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
        .send({
          username: other.username,
          currentPassword: DEFAULT_PASSWORD,
          ...extra
        });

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
          .send({
            username: user.username,
            currentPassword: DEFAULT_PASSWORD,
            ...extra
          });

        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: "Server error" });
      }
    );
  });
});
