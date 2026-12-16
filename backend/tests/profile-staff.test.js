import { beforeEach, describe, expect, it } from "vitest";
import User from "../models/User.js";
import { request } from "./helpers/testApp.js";
import { staffRequest } from "./helpers/moderation.js";
import { createUser, fixtures, seedRoleUsers } from "./helpers/users.js";

let user;
let cookie;

// A role change from the session `as`, carrying a fresh second-factor code.
const setRole = (username, role, as = cookie) =>
  staffRequest("put", `/api/profile/updaterole/${username}`, as, { role });

beforeEach(async () => {
  // Main test user, a superadmin
  user = await createUser({ username: "testuser", role: "superadmin" });
  cookie = user.cookie;

  // Users for role-based access tests
  await seedRoleUsers();
});

describe("PUT /api/profile/updaterole/:username", () => {
  it("should reject unauthenticated user with 401", async () => {
    const res = await request
      .put("/api/profile/updaterole/testuser")
      .send({ role: "admin" });
    expect(res.status).toBe(401);
  });

  it("should return 404 if user not found", async () => {
    const res = await setRole("nonexistent", "admin");

    expect(res.status).toBe(404);
    expect(res.body.message).toMatch(/User not found/);
  });

  it("should forbid changing your own role", async () => {
    const res = await setRole(user.username, "admin");

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/your own account/);
  });

  it("should forbid superadmin from promoting user to superadmin", async () => {
    const res = await setRole("basic_user", "superadmin");

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/Unauthorised attempt/i);
  });

  it("should allow superadmin to promote user to admin", async () => {
    const res = await setRole("basic_user", "admin");

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/changed to admin/i);
  });

  it("should allow superadmin to demote admin to user", async () => {
    const res = await setRole("admin_user", "user");

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/changed to user/i);
  });

  it("should forbid superadmin from demoting superadmin to user", async () => {
    const res = await setRole("superadmin_user", "user");

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/Unauthorised attempt/i);
  });

  it("should allow superadmin to demote superadmin to admin", async () => {
    const res = await setRole("superadmin_user", "admin");

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/changed to admin/i);
  });

  it("should forbid admin from promoting user to superadmin", async () => {
    const res = await setRole(
      "basic_user",
      "superadmin",
      fixtures.admin.cookie
    );

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/Unauthorised attempt/);
  });

  it("should allow admin to promote user to admin", async () => {
    const res = await setRole("basic_user", "admin", fixtures.admin.cookie);

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/changed to admin/i);
  });

  it("should forbid admin from changing admin role", async () => {
    const res = await setRole(
      "admin_user",
      "superadmin",
      fixtures.admin.cookie
    );

    expect(res.status).toBe(403);

    const res2 = await setRole("admin_user", "user", fixtures.admin.cookie);

    expect(res2.status).toBe(403);
  });

  it("should forbid admin from changing superadmin role", async () => {
    const res = await setRole(user.username, "admin", fixtures.admin.cookie);

    expect(res.status).toBe(403);

    const res2 = await setRole(user.username, "user", fixtures.admin.cookie);

    expect(res2.status).toBe(403);
  });

  it("should forbid user from changing anyone’s role", async () => {
    const res = await setRole("basic_user", "admin", fixtures.basic.cookie);

    expect(res.status).toBe(403);
  });
});

describe("GET /api/profile/manage/:username", () => {
  it("should reject unauthenticated access", async () => {
    const res = await request.get("/api/profile/manage/basic_user");
    expect(res.status).toBe(401);
  });

  it("should forbid normal users from accessing manage endpoint", async () => {
    const res = await request
      .get("/api/profile/manage/admin_user")
      .set("Cookie", fixtures.basic.cookie);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it("should forbid admin from managing their own account", async () => {
    const res = await request
      .get("/api/profile/manage/admin")
      .set("Cookie", fixtures.admin.cookie);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe(
      "You cannot manage your own account's status"
    );
  });

  it("should forbid admin from managing a superadmin", async () => {
    const res = await request
      .get("/api/profile/manage/superadmin_user")
      .set("Cookie", fixtures.admin.cookie);

    expect(res.status).toBe(403);
    expect(res.body.message).toBe("Unauthorised attempt.");
  });

  it("should allow superadmin to manage admin", async () => {
    const res = await request
      .get("/api/profile/manage/admin_user")
      .set("Cookie", fixtures.superadmin.cookie);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      username: "admin_user",
      role: "admin",
      verified: true,
      chatBan: false,
      gameBan: false,
      profilePicture: ""
    });
  });

  it("should allow admin to manage a user", async () => {
    const res = await request
      .get("/api/profile/manage/basic_user")
      .set("Cookie", fixtures.admin.cookie);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      username: "basic_user",
      role: "user",
      verified: true,
      chatBan: false,
      gameBan: false,
      profilePicture: ""
    });
  });

  it("should return 400 for a non-existent user", async () => {
    const res = await request
      .get("/api/profile/manage/ghost_user")
      .set("Cookie", fixtures.superadmin.cookie);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("User not found.");
  });
});

describe("POST /api/profile/ban", () => {
  it("should reject unauthenticated access", async () => {
    const res = await request.post("/api/profile/ban").send({});
    expect(res.status).toBe(401);
  });

  it("should forbid a normal user from banning", async () => {
    const res = await staffRequest(
      "post",
      "/api/profile/ban",
      fixtures.basic.cookie,
      { bannedUser: "basic_user", reason: "Cheating" }
    );

    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it("should ban a user as admin", async () => {
    const res = await staffRequest(
      "post",
      "/api/profile/ban",
      fixtures.admin.cookie,
      {
        bannedUser: "basic_user",
        reason: "Toxic behaviour",
        unban: false
      }
    );

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("User banned successfully.");
  });

  it("should unban a user as superadmin", async () => {
    await User.updateOne({ username: "basic_user" }, { gameBan: true });
    const res = await staffRequest(
      "post",
      "/api/profile/ban",
      fixtures.superadmin.cookie,
      {
        bannedUser: "basic_user",
        reason: "Apology accepted",
        unban: true
      }
    );

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("User banned successfully.");
  });

  it("should return 400 if user already banned/unbanned", async () => {
    const res = await staffRequest(
      "post",
      "/api/profile/ban",
      fixtures.superadmin.cookie,
      { bannedUser: "basic_user", reason: "Testing", unban: true }
    );

    expect(res.status).toBe(400);
    expect(res.body.message).toContain("User not found or user already");
  });
});

describe("POST /api/profile/chatban", () => {
  it("should reject unauthenticated access", async () => {
    const res = await request.post("/api/profile/chatban").send({});
    expect(res.status).toBe(401);
  });

  it("should forbid a normal user from chat banning", async () => {
    const res = await staffRequest(
      "post",
      "/api/profile/chatban",
      fixtures.basic.cookie,
      { bannedUser: "basic_user", reason: "Spamming" }
    );

    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it("should chatban a user as admin", async () => {
    const res = await staffRequest(
      "post",
      "/api/profile/chatban",
      fixtures.admin.cookie,
      { bannedUser: "basic_user", reason: "Toxic chat", unban: false }
    );

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("User chat banned successfully.");
  });

  it("should un-chatban a user as superadmin", async () => {
    await User.updateOne({ username: "basic_user" }, { chatBan: true });
    const res = await staffRequest(
      "post",
      "/api/profile/chatban",
      fixtures.superadmin.cookie,
      {
        bannedUser: "basic_user",
        reason: "Pardon granted",
        unban: true
      }
    );

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("User chat banned successfully.");
  });

  it("should return 400 if user already chat banned/unbanned", async () => {
    const res = await staffRequest(
      "post",
      "/api/profile/chatban",
      fixtures.admin.cookie,
      { bannedUser: "basic_user", reason: "Testing", unban: true }
    );

    expect(res.status).toBe(400);
    expect(res.body.message).toContain("User not found or user already chat");
  });
});
