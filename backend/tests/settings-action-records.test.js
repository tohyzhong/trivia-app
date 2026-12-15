import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import { passwordTail, signLink } from "../utils/links.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { DEFAULT_PASSWORD, createUser } from "./helpers/users.js";

let errorLog;

beforeEach(() => {
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

const verifyAction = (action, owner, claims, body) =>
  request.post("/api/settings/verify-action").send({
    action,
    token: signLink(
      action,
      {
        sub: owner.id,
        email: owner.email,
        ph: passwordTail(owner.user),
        ...claims
      },
      "1h"
    ),
    ...body
  });

const changeEmail = (owner) =>
  verifyAction("change-email", owner, { newEmail: "moved@example.test" });

describe("a change-email link", () => {
  it("tells the old address which account moved, and logs no error", async () => {
    const owner = await createUser();

    expect((await changeEmail(owner)).status).toBe(200);

    const [notice] = mail.to(owner.email);
    expect(notice.html).toContain(owner.username);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("records no second change when it is refused as used", async () => {
    const owner = await createUser();
    await changeEmail(owner);

    expect((await changeEmail(owner)).status).toBe(400);

    expect(await AuditLog.countDocuments({ action: "email_change" })).toBe(1);
  });
});

describe("a change-password link", () => {
  it("records no change when the new password is refused", async () => {
    const owner = await createUser();

    const res = await verifyAction(
      "change-password",
      owner,
      {},
      { newPassword: DEFAULT_PASSWORD }
    );

    expect(res.status).toBe(400);
    expect(await AuditLog.countDocuments()).toBe(0);
  });
});

describe("the current password check", () => {
  it("answers a server error and mails nothing when it cannot be made", async () => {
    const owner = await createUser();
    vi.spyOn(bcrypt, "compare").mockRejectedValueOnce(new Error("hash broke"));

    const res = await request
      .post("/api/settings/change-password")
      .timeout(5000)
      .set("Cookie", owner.cookie)
      .send({ username: owner.username, currentPassword: DEFAULT_PASSWORD });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Server error" });
    expect(mail.sent).toHaveLength(0);
  });
});
