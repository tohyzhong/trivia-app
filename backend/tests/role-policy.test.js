import { describe, expect, it, vi } from "vitest";
import SuperadminGuard from "../models/SuperadminGuard.js";
import User from "../models/User.js";
import authenticate, {
  assertCanChangeRole,
  assertCanModerate,
  requireRole
} from "../routes/authMiddleware.js";
import { concurrently } from "./helpers/concurrently.js";
import { staffRequest } from "./helpers/moderation.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const moderation = {
  manage: (cookie, username) =>
    request.get(`/api/profile/manage/${username}`).set("Cookie", cookie),
  ban: (cookie, username, unban = false) =>
    staffRequest("post", "/api/profile/ban", cookie, {
      bannedUser: username,
      reason: "test",
      unban
    }),
  chatban: (cookie, username, unban = false) =>
    staffRequest("post", "/api/profile/chatban", cookie, {
      bannedUser: username,
      reason: "test",
      unban
    }),
  role: (cookie, username, role) =>
    staffRequest("put", `/api/profile/updaterole/${username}`, cookie, { role })
};

const onAdmin = (action) => (cookie) => action(cookie, "admin");
const everyRoute = {
  manage: onAdmin(moderation.manage),
  ban: onAdmin(moderation.ban),
  chatban: onAdmin(moderation.chatban),
  updaterole: (cookie) => moderation.role(cookie, "admin", "user")
};

describe("moderation routes reject callers below admin", () => {
  it.each(Object.keys(everyRoute))("%s: a user gets 403", async (route) => {
    const res = await everyRoute[route](fixtures.basic.cookie);
    expect(res.status).toBe(403);
  });

  it.each(Object.keys(everyRoute))(
    "%s: an account stored without a role gets 403",
    async (route) => {
      const { cookie, user } = await createUser();
      await User.collection.updateOne(
        { _id: user._id },
        { $unset: { role: 1 } }
      );

      const res = await everyRoute[route](cookie);
      expect(res.status).toBe(403);
    }
  );
});

describe("an actor cannot moderate themselves or an equal or higher role", () => {
  const { admin, superadmin } = fixtures;

  it.each([
    ["ban", () => moderation.ban(admin.cookie, "superadmin")],
    ["unban", () => moderation.ban(admin.cookie, "superadmin", true)],
    ["chatban", () => moderation.chatban(admin.cookie, "superadmin")],
    ["ban self", () => moderation.ban(admin.cookie, "admin")],
    ["chatban self", () => moderation.chatban(admin.cookie, "admin")],
    ["ban a peer", () => moderation.ban(admin.cookie, "peer")],
    ["ban a superadmin peer", () => moderation.ban(superadmin.cookie, "peer2")]
  ])("%s answers 403 and changes nothing", async (_label, act) => {
    await createUser({ username: "peer", role: "admin" });
    await createUser({ username: "peer2", role: "superadmin" });
    await User.updateMany({}, { gameBan: true, chatBan: true });

    const res = await act();

    expect(res.status).toBe(403);
    const unchanged = await User.countDocuments({
      gameBan: true,
      chatBan: true
    });
    expect(unchanged).toBe(await User.countDocuments());
  });

  it("an admin still bans a user, a superadmin still bans an admin", async () => {
    await createUser({ username: "victim" });

    const byAdmin = await moderation.ban(admin.cookie, "victim");
    const bySuperadmin = await moderation.chatban(superadmin.cookie, "admin");

    expect([byAdmin.status, bySuperadmin.status]).toEqual([200, 200]);
    expect((await User.findOne({ username: "victim" })).gameBan).toBe(true);
    expect((await User.findOne({ username: "admin" })).chatBan).toBe(true);
  });

  it("manage refuses a peer", async () => {
    await createUser({ username: "peer", role: "admin" });
    const res = await moderation.manage(admin.cookie, "peer");
    expect(res.status).toBe(403);
  });

  it("manage lets a superadmin open another superadmin", async () => {
    await createUser({ username: "peer2", role: "superadmin" });
    const res = await moderation.manage(superadmin.cookie, "peer2");
    expect(res.status).toBe(200);
    expect(res.body.role).toBe("superadmin");
  });

  it("treats a stored role it does not know as the highest", async () => {
    const { user } = await createUser({ username: "odd" });
    await User.collection.updateOne(
      { _id: user._id },
      { $set: { role: "owner" } }
    );

    const res = await moderation.ban(admin.cookie, "odd");

    expect(res.status).toBe(403);
    expect((await User.findOne({ username: "odd" })).gameBan).toBe(false);
  });

  it("treats an account stored without a role as a user", async () => {
    const { user } = await createUser({ username: "legacy" });
    await User.collection.updateOne({ _id: user._id }, { $unset: { role: 1 } });

    const banned = await moderation.ban(admin.cookie, "legacy");
    const promoted = await moderation.role(admin.cookie, "legacy", "admin");

    expect([banned.status, promoted.status]).toEqual([200, 200]);
    expect((await User.findOne({ username: "legacy" })).role).toBe("admin");
  });
});

// The status of the error a policy check throws, or undefined when it lets the action through.
const refusalOf = (check) => {
  try {
    check();
  } catch (err) {
    return err.status;
  }
};

describe("the moderation policy", () => {
  const actor = (role) => ({ _id: "actor", role });
  const target = (role) => ({ _id: "target", role });

  it.each([
    ["a user on an account stored without a role", actor("user"), target()],
    ["an account stored without a role on another", actor(), target()],
    ["an unknown role on a user", actor("moderator"), target("user")]
  ])("refuses %s", (_label, who, whom) => {
    expect(refusalOf(() => assertCanModerate(who, whom))).toBe(403);
  });

  it("lets an admin act on a user, also one stored without a role", () => {
    expect(refusalOf(() => assertCanModerate(actor("admin"), target()))).toBe(
      undefined
    );
    expect(
      refusalOf(() => assertCanModerate(actor("admin"), target("user")))
    ).toBe(undefined);
  });

  it.each([
    ["superadmin", "user", "admin", true],
    ["superadmin", "admin", "superadmin", true],
    ["superadmin", "admin", "user", true],
    ["superadmin", "superadmin", "admin", true],
    ["superadmin", "user", "superadmin", false],
    ["admin", "user", "admin", true],
    ["admin", "user", "superadmin", false],
    ["admin", "admin", "user", false]
  ])("%s moves a %s to %s: %s", (who, from, to, allowed) => {
    const refusal = refusalOf(() =>
      assertCanChangeRole(actor(who), target(from), to)
    );

    expect(refusal).toBe(allowed ? undefined : 403);
  });
});

describe("requireRole", () => {
  const response = () => {
    const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
    return res;
  };

  it("lets a listed role through and refuses a request without a user", () => {
    const next = vi.fn();
    const refused = response();

    requireRole("admin")({ user: { role: "admin" } }, response(), next);
    requireRole("admin")({}, refused, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(refused.status).toHaveBeenCalledWith(403);
  });
});

describe("authenticate", () => {
  it("passes on a request an earlier guard already authenticated", async () => {
    const res = { status: vi.fn() };
    const next = vi.fn();

    await authenticate({ user: { username: "ann" }, cookies: {} }, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe("moderation bodies are checked", () => {
  const { superadmin } = fixtures;
  const send = (path, body, method = "post") =>
    staffRequest(method, path, superadmin.cookie, body);

  it.each([
    ["ban", "/api/profile/ban"],
    ["chatban", "/api/profile/chatban"]
  ])("%s answers 400 for a wrong type or a missing flag", async (_n, path) => {
    const bad = [
      { bannedUser: { $ne: "x" }, reason: "r", unban: false },
      { bannedUser: "basic", reason: "r" },
      { bannedUser: "basic", reason: "r", unban: "false" },
      { bannedUser: "basic", reason: ["r"], unban: false }
    ];
    for (const body of bad) expect((await send(path, body)).status).toBe(400);
    expect((await User.findOne({ username: "basic" })).gameBan).toBe(false);
  });

  it("updaterole answers 400 for a role that is not one of the three", async () => {
    for (const role of [{ $ne: "user" }, "owner", undefined, 1]) {
      const res = await send("/api/profile/updaterole/basic", { role }, "put");
      expect(res.status).toBe(400);
    }
  });
});

describe("question edit and delete need an admin", () => {
  const id = "000000000000000000002000";
  const routes = ["classic", "knowledge"].flatMap((type) => [
    ["put", `/api/questions/update-${type}/${id}`],
    ["delete", `/api/questions/delete-${type}/${id}`]
  ]);

  it.each(routes)("%s %s: a user gets 403", async (method, path) => {
    const res = await request[method](path)
      .set("Cookie", fixtures.basic.cookie)
      .send({});
    expect(res.status).toBe(403);
  });

  it.each(routes)("%s %s: no stored role gets 403", async (method, path) => {
    const { cookie, user } = await createUser();
    await User.collection.updateOne({ _id: user._id }, { $unset: { role: 1 } });

    const res = await request[method](path).set("Cookie", cookie).send({});
    expect(res.status).toBe(403);
  });
});

describe("role changes", () => {
  it("bumps the target's token version and signs them out", async () => {
    const promoted = await createUser();

    const res = await moderation.role(
      fixtures.superadmin.cookie,
      promoted.username,
      "admin"
    );

    expect(res.status).toBe(200);
    const stored = await User.findById(promoted.id);
    expect([stored.role, stored.tokenVersion]).toEqual(["admin", 1]);
    const stale = await moderation.manage(promoted.cookie, "basic");
    expect(stale.status).toBe(401);
  });

  it("two superadmins demoting each other never leaves zero superadmins", async () => {
    const other = await createUser({ role: "superadmin" });
    const [first, second] = [fixtures.superadmin, other];

    for (let round = 0; round < 8; round++) {
      // The guard document exists only after the first removal of a superadmin: every round is a first.
      await SuperadminGuard.deleteMany({});
      // Each round spends a code per account, and only a few time steps are open at once.
      await User.updateMany(
        { _id: { $in: [first.id, other.id] } },
        {
          $set: { role: "superadmin", tokenVersion: 0 },
          $unset: { "mfa.lastStep": "" }
        }
      );
      const results = await concurrently(2, (i) =>
        i === 0
          ? moderation.role(first.cookie, second.username, "admin")
          : moderation.role(second.cookie, first.username, "admin")
      );

      // A request can also meet its own demotion first: 401 (signed out) or 403 (no longer staff).
      const statuses = results.map((res) => res.status);
      expect(
        statuses.every((status) => [200, 401, 403, 409].includes(status))
      ).toBe(true);
      // Exactly one demotion went through, so exactly one superadmin is left.
      expect(statuses.filter((status) => status === 200)).toHaveLength(1);
      expect(await User.countDocuments({ role: "superadmin" })).toBe(1);
      // The refused demotion wrote nothing: its target keeps the role and the version it had.
      const stored = await User.find({ _id: { $in: [first.id, other.id] } });
      const [kept] = stored.filter((u) => u.role === "superadmin");
      expect(kept.tokenVersion ?? 0).toBe(0);
    }
  });
});
