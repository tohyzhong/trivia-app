import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import User from "../models/User.js";
import { setBan } from "../utils/moderation.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { staffRequest } from "./helpers/moderation.js";
import { createUser, fixtures } from "./helpers/users.js";

const { superadmin } = fixtures;

afterEach(() => vi.restoreAllMocks());

const ban = (route, bannedUser) =>
  staffRequest("post", `/api/profile/${route}`, superadmin.cookie, {
    bannedUser,
    reason: "test",
    unban: false
  });
const changeRole = (username, role) =>
  staffRequest(
    "put",
    `/api/profile/updaterole/${username}`,
    superadmin.cookie,
    { role }
  );

// Another moderator's role change lands after this request checked the target and before it writes.
function promoteBeforeWrite(username) {
  const real = User.findOneAndUpdate.bind(User);
  vi.spyOn(User, "findOneAndUpdate").mockImplementationOnce(async (...args) => {
    await User.updateOne({ username }, { $set: { role: "admin" } });
    return real(...args);
  });
}

describe("a moderation action that changes nothing", () => {
  it("refuses a role change when the role changed meanwhile, with no row and no sign-out", async () => {
    await createUser({ username: "moved" });
    promoteBeforeWrite("moved");

    const res = await changeRole("moved", "admin");

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Role changed meanwhile, retry" });
    expect(await AuditLog.countDocuments({ target: "moved" })).toBe(0);
    expect(socketFake.disconnected).toEqual([]);
  });

  it("writes no second row and closes no socket for a ban already in place", async () => {
    await createUser({ username: "muted", chatBan: true });

    const res = await ban("chatban", "muted");

    expect(res.status).toBe(400);
    expect(await AuditLog.countDocuments({ target: "muted" })).toBe(0);
    expect(socketFake.disconnected).toEqual([]);
  });

  it("keeps a player in the lobby when a promotion made the ban a no-op", async () => {
    const lobby = await createLobby({ members: 2 });
    const [, { username }] = lobby.players;
    promoteBeforeWrite(username);

    const res = await ban("ban", username);

    expect(res.status).toBe(400);
    expect((await lobby.document()).players).toHaveProperty(username);
  });

  it("answers 400, not a server error, for a ban of a name no account has", async () => {
    const res = await ban("ban", "nobody_here");

    expect(res.status).toBe(400);
  });
});

describe("a ban lookup given a query operator instead of a value", () => {
  const req = { user: { username: "moderator", role: "superadmin" } };

  it.each([
    ["as the username", { $in: ["bystander"] }, false],
    ["as the unban flag", "bystander", { $ne: true }]
  ])("refuses it %s and bans nobody", async (_label, username, unban) => {
    await createUser({ username: "bystander" });

    await expect(
      setBan(req, username, "chatBan", unban, "test")
    ).rejects.toThrow(mongoose.Error.CastError);

    const stored = await User.findOne({ username: "bystander" }).lean();
    expect(stored.chatBan).toBe(false);
    expect(await AuditLog.countDocuments({ target: "bystander" })).toBe(0);
  });
});

describe("the audit row of a role change", () => {
  it("names the higher role an account is demoted from", async () => {
    await createUser({ username: "stepping_down", role: "admin" });

    await changeRole("stepping_down", "user");

    const row = await AuditLog.findOne({ target: "stepping_down" }).lean();
    expect(row.detail).toBe("admin to user");
  });
});

describe("a role change by an admin", () => {
  it("promotes a user while no superadmin account exists", async () => {
    await User.deleteMany({ role: "superadmin" });
    await createUser({ username: "newcomer" });

    const res = await staffRequest(
      "put",
      "/api/profile/updaterole/newcomer",
      fixtures.admin.cookie,
      { role: "admin" }
    );

    expect(res.status).toBe(200);
    expect((await User.findOne({ username: "newcomer" })).role).toBe("admin");
  });
});
