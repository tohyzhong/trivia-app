import { afterEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import User from "../models/User.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { DEFAULT_PASSWORD, createUser, loginAs } from "./helpers/users.js";

afterEach(() => vi.restoreAllMocks());

describe("a password change whose audit row cannot be written", () => {
  it("keeps the old password and sessions, so the same link still works", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = await createUser();
    const cookie = await loginAs(request, user);
    await request
      .post("/api/settings/change-password")
      .set("Cookie", cookie)
      .send({ username: user.username, currentPassword: DEFAULT_PASSWORD });
    const link = {
      token: tokenFromMail(mail.to(user.email).at(-1)),
      action: "change-password",
      newPassword: "a fresh valid passphrase"
    };
    const stored = () => User.findById(user.id, "password tokenVersion").lean();
    const before = await stored();
    vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

    const first = await request.post("/api/settings/verify-action").send(link);

    expect(first.status).toBe(500);
    expect(await stored()).toEqual(before);

    const second = await request.post("/api/settings/verify-action").send(link);

    expect(second.status).toBe(200);
  });
});
