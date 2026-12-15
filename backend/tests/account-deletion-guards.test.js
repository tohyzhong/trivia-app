import { afterEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import Friend from "../models/Friend.js";
import Profile from "../models/Profile.js";
import SuperadminGuard from "../models/SuperadminGuard.js";
import User from "../models/User.js";
import { signLink } from "../utils/links.js";
import { socketFake } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const confirmDeletion = ({ id, email }) =>
  request.post("/api/settings/verify-action").send({
    action: "delete-account",
    token: signLink("delete-account", { sub: id, email }, "1h")
  });

afterEach(() => vi.restoreAllMocks());

describe("deleting an account", () => {
  it("lets a player delete their account while the site has no superadmin", async () => {
    await User.deleteMany({ role: "superadmin" });
    const owner = await createUser();

    const res = await confirmDeletion(owner);

    expect(res.status).toBe(200);
    expect(await User.exists({ _id: owner.id })).toBeNull();
  });

  it("removes the friend links in both directions and keeps everyone else's", async () => {
    const owner = await createUser();
    await Friend.create([
      { from: owner.username, to: "ann" },
      { from: "bob", to: owner.username },
      { from: "ann", to: "bob" }
    ]);

    const res = await confirmDeletion(owner);

    expect(res.status).toBe(200);
    const left = await Friend.find().lean();
    expect(left.map(({ from, to }) => [from, to])).toEqual([["ann", "bob"]]);
  });

  it.each([
    ["an admin", "admin", "admin"],
    ["an account stored without a role", undefined, "user"]
  ])("records the role of %s in the audit row", async (_, role, recorded) => {
    const owner = await createUser({ role: role ?? "user" });
    if (!role)
      await User.collection.updateOne(
        { username: owner.username },
        { $unset: { role: "" } }
      );

    const res = await confirmDeletion(owner);

    expect(res.status).toBe(200);
    const row = await AuditLog.findOne({ action: "account_delete" }).lean();
    expect(row.actorRole).toBe(recorded);
  });

  it("refuses when the account becomes the only superadmin while it is being deleted", async () => {
    await User.deleteMany({ role: "superadmin" });
    const owner = await createUser();
    const deleteOne = User.deleteOne.bind(User);
    vi.spyOn(User, "deleteOne").mockImplementationOnce(async (...args) => {
      await User.updateOne({ _id: owner.id }, { role: "superadmin" });
      return deleteOne(...args);
    });

    const res = await confirmDeletion(owner);

    expect(res.status).toBe(409);
    expect(await User.exists({ _id: owner.id })).not.toBeNull();
    expect(await AuditLog.countDocuments()).toBe(0);
    expect(socketFake.disconnected).toEqual([]);
  });

  it("answers that the link is used when the account goes while the deletion starts", async () => {
    const owner = await createUser();
    const ensureGuard = SuperadminGuard.updateOne.bind(SuperadminGuard);
    vi.spyOn(SuperadminGuard, "updateOne").mockImplementationOnce(
      async (...args) => {
        await User.deleteOne({ _id: owner.id });
        return ensureGuard(...args);
      }
    );

    const res = await confirmDeletion(owner);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "This token has already been used." });
    expect(socketFake.disconnected).toEqual([]);
  });

  it("keeps the profile and friends when the delete removes no account", async () => {
    const owner = await createUser();
    await Friend.create({ from: owner.username, to: "ann" });
    vi.spyOn(User, "deleteOne").mockResolvedValueOnce({ deletedCount: 0 });

    const res = await confirmDeletion(owner);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "This token has already been used." });
    expect(await AuditLog.countDocuments({ action: "account_delete" })).toBe(0);
    expect(await Profile.exists({ username: owner.username })).not.toBeNull();
    expect(await Friend.countDocuments({ from: owner.username })).toBe(1);
  });
});
