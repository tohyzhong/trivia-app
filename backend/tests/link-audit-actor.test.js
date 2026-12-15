import { describe, expect, it } from "vitest";
import AuditLog from "../models/AuditLog.js";
import User from "../models/User.js";
import { signBoundLink, signLink } from "../utils/links.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const verifyAction = (action, token, extra) =>
  request.post("/api/settings/verify-action").send({ action, token, ...extra });

const changePassword = (user) =>
  verifyAction(
    "change-password",
    signBoundLink("change-password", user, "1h"),
    {
      newPassword: "Fresh-Pass-7391"
    }
  );

describe("signing a link", () => {
  it("is refused for a purpose no verifier knows", () => {
    expect(() => signLink("bogus", { sub: "x" }, "1h")).toThrow(
      "Unknown purpose bogus"
    );
  });
});

describe("the audit row of an action taken by link", () => {
  it.each([
    ["an admin", "admin", false],
    ["an account stored without a role", "user", true]
  ])("gives %s the role %s", async (_, actorRole, storedWithoutRole) => {
    const owner = await createUser({ role: actorRole });
    // A raw write: Mongoose would put the schema's default role back.
    if (storedWithoutRole)
      await User.collection.updateOne(
        { _id: owner.user._id },
        { $unset: { role: "" } }
      );

    const res = await changePassword(owner.user);

    expect(res.status).toBe(200);
    const row = await AuditLog.findOne({ action: "password_change" }).lean();
    expect(row).toMatchObject({
      actor: owner.username,
      actorRole,
      target: owner.username
    });
  });
});

describe("a delete-account link whose account is already gone", () => {
  it("answers that it was used", async () => {
    const owner = await createUser();
    const token = signLink(
      "delete-account",
      { sub: owner.id, email: owner.email },
      "1h"
    );
    expect((await verifyAction("delete-account", token)).status).toBe(200);

    const again = await verifyAction("delete-account", token);

    expect(again.status).toBe(400);
    expect(again.body).toEqual({ error: "This token has already been used." });
  });
});
