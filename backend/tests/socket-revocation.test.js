import { describe, expect, it } from "vitest";
import { mail, socketFake, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { staffRequest } from "./helpers/moderation.js";
import { createUser, fixtures } from "./helpers/users.js";

const NEW_PASSWORD = "Fresh1password";

const revoked = (username) =>
  socketFake.disconnected.filter((entry) => entry.room === `user:${username}`);

async function mailedToken(user, send) {
  expect((await send()).status).toBe(200);
  return tokenFromMail(mail.to(user.email).at(-1));
}

describe("a session that is revoked", () => {
  it("closes the open sockets on a password reset", async () => {
    const user = await createUser();
    const token = await mailedToken(user, () =>
      request.post("/api/auth/forgotpassword").send({ email: user.email })
    );

    const res = await request
      .post("/api/auth/resetpassword")
      .send({ token, password: NEW_PASSWORD });

    expect(res.status).toBe(200);
    expect(revoked(user.username)).toEqual([
      { room: `user:${user.username}`, close: true }
    ]);
  });

  it("closes the open sockets on a password change", async () => {
    const user = await createUser();
    const token = await mailedToken(user, () =>
      request
        .post("/api/settings/change-password")
        .set("Cookie", user.cookie)
        .send({ username: user.username })
    );

    const res = await request
      .post("/api/settings/verify-action")
      .send({ token, action: "change-password", newPassword: NEW_PASSWORD });

    expect(res.status).toBe(200);
    expect(revoked(user.username)).toHaveLength(1);
  });

  it("closes the open sockets on a role change", async () => {
    const target = await createUser({ role: "user" });

    const res = await staffRequest(
      "put",
      `/api/profile/updaterole/${target.username}`,
      fixtures.superadmin.cookie,
      { role: "admin" }
    );

    expect(res.status).toBe(200);
    expect(revoked(target.username)).toHaveLength(1);
  });

  it("closes the open sockets on account deletion", async () => {
    const user = await createUser();
    const token = await mailedToken(user, () =>
      request
        .post("/api/settings/delete-account")
        .set("Cookie", user.cookie)
        .send({ username: user.username })
    );

    const res = await request
      .post("/api/settings/verify-action")
      .send({ token, action: "delete-account" });

    expect(res.status).toBe(200);
    expect(revoked(user.username)).toHaveLength(1);
  });
});
