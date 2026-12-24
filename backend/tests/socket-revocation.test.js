import { afterEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import { closeUserSockets } from "../utils/revoke.js";
import { passwordTail, signLink } from "../utils/links.js";
import { mail, socketFake, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { staffRequest } from "./helpers/moderation.js";
import { DEFAULT_PASSWORD, createUser, fixtures } from "./helpers/users.js";

const NEW_PASSWORD = "Fresh1password";

afterEach(() => {
  vi.restoreAllMocks();
});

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
        .send({ username: user.username, currentPassword: DEFAULT_PASSWORD })
    );

    const res = await request
      .post("/api/settings/verify-action")
      .send({ token, action: "change-password", newPassword: NEW_PASSWORD });

    expect(res.status).toBe(200);
    expect(revoked(user.username)).toHaveLength(1);
  });

  it.each([
    [
      "change-password",
      (user) => ({
        sub: user.id,
        ph: passwordTail(user.user),
        email: user.email
      })
    ],
    [
      "change-email",
      (user) => ({
        sub: user.id,
        email: user.email,
        ph: passwordTail(user.user),
        newEmail: "new.address@example.org"
      })
    ]
  ])(
    "leaves the sockets open on %s when its change is undone because its audit row cannot be written",
    async (action, claimsOf) => {
      const user = await createUser();
      vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

      const res = await request.post("/api/settings/verify-action").send({
        action,
        token: signLink(action, claimsOf(user), "1h"),
        ...(action === "change-password" && { newPassword: NEW_PASSWORD })
      });

      expect(res.status).toBe(500);
      expect(revoked(user.username)).toEqual([]);
    }
  );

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
        .send({ username: user.username, currentPassword: DEFAULT_PASSWORD })
    );

    const res = await request
      .post("/api/settings/verify-action")
      .send({ token, action: "delete-account" });

    expect(res.status).toBe(200);
    expect(revoked(user.username)).toHaveLength(1);
  });

  it("keeps going when there is no Socket.IO instance to close", () => {
    const inRoom = socketFake.io.in;
    socketFake.io.in = () => {
      throw new Error("Socket.IO not initialized.");
    };

    try {
      expect(() => closeUserSockets("anyone")).not.toThrow();
    } finally {
      socketFake.io.in = inRoom;
    }
  });
});
