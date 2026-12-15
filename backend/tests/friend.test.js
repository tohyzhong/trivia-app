import { beforeEach, describe, expect, test } from "vitest";
import Friend from "../models/Friend.js";
import Profile from "../models/Profile.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures, seedRoleUsers } from "./helpers/users.js";

let user;

beforeEach(async () => {
  user = await createUser({ username: "testuser", role: "superadmin" });
  await seedRoleUsers();
});

describe("PUT /api/friends/:username/add", () => {
  test("Add friend: sends a friend request", async () => {
    const res = await request
      .put(`/api/friends/${user.username}/add`)
      .set("Cookie", user.cookie)
      .send({ friendUsername: "superadmin_user" });

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/Friend request sent/);
  });

  test("Add friend: cannot add yourself", async () => {
    const res = await request
      .put(`/api/friends/${user.username}/add`)
      .set("Cookie", user.cookie)
      .send({ friendUsername: user.username });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("You cannot add yourself as a friend.");
  });

  test("Add friend: unknown user is refused and nothing is stored", async () => {
    const res = await request
      .put(`/api/friends/${user.username}/add`)
      .set("Cookie", user.cookie)
      .send({ friendUsername: "nobody_here" });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe("User not found.");
    expect(await Friend.countDocuments({ to: "nobody_here" })).toBe(0);
  });

  test("Add friend: duplicate request", async () => {
    await createUser({ username: "duplicate" });
    await request
      .put(`/api/friends/${user.username}/add`)
      .set("Cookie", user.cookie)
      .send({ friendUsername: "duplicate" });

    const res = await request
      .put(`/api/friends/${user.username}/add`)
      .set("Cookie", user.cookie)
      .send({ friendUsername: "duplicate" });

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("Friend request already sent.");
  });
});

describe("PUT /api/friends/:username/remove", () => {
  test("Remove friend: success", async () => {
    await createUser({ username: "duplicate" });
    await request
      .put(`/api/friends/${user.username}/add`)
      .set("Cookie", user.cookie)
      .send({ friendUsername: "duplicate" });

    const res = await request
      .put(`/api/friends/${user.username}/remove`)
      .set("Cookie", user.cookie)
      .send({ friendUsername: "duplicate" });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Friend removed successfully.");
  });

  test("Remove friend: not friends", async () => {
    const res = await request
      .put(`/api/friends/${user.username}/remove`)
      .set("Cookie", user.cookie)
      .send({ friendUsername: "nonexistent_user" });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe("You are not friends with nonexistent_user.");
  });
});

describe("POST /api/friends/:username/all", () => {
  beforeEach(async () => {
    await Profile.updateOne(
      { username: "admin" },
      { profilePicture: "admin.jpg" }
    );
    await Profile.updateOne(
      { username: "basic" },
      { profilePicture: "basic.jpg" }
    );

    // user <-> admin (mutual)
    await request
      .put(`/api/friends/${user.username}/add`)
      .set("Cookie", user.cookie)
      .send({ friendUsername: "admin" });

    await request
      .put(`/api/friends/admin/add`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ friendUsername: user.username });

    // user <- basic (incoming only)
    await request
      .put(`/api/friends/basic/add`)
      .set("Cookie", fixtures.basic.cookie)
      .send({ friendUsername: user.username });

    // user -> superadmin_user (outgoing only)
    await request
      .put(`/api/friends/${user.username}/add`)
      .set("Cookie", user.cookie)
      .send({ friendUsername: "superadmin_user" });
  });

  test("Fetch mutual friends only", async () => {
    const res = await request
      .post(`/api/friends/${user.username}/all`)
      .set("Cookie", user.cookie)
      .send({ mutual: true, incoming: false });

    expect(res.status).toBe(200);
    expect(res.body.mutual).toEqual([
      expect.objectContaining({
        username: "admin",
        profilePicture: "admin.jpg"
      })
    ]);
    expect(res.body.incoming).toEqual([]);
    expect(res.body.message).toBe("Friends fetched.");
  });

  test("Fetch incoming requests only", async () => {
    const res = await request
      .post(`/api/friends/${user.username}/all`)
      .set("Cookie", user.cookie)
      .send({ mutual: false, incoming: true });

    expect(res.status).toBe(200);
    expect(res.body.mutual).toEqual([]);
    expect(res.body.incoming).toEqual([
      expect.objectContaining({
        username: "basic",
        profilePicture: "basic.jpg"
      })
    ]);
    expect(res.body.message).toBe("Friends fetched.");
  });

  test("Fetch both mutual and incoming", async () => {
    const res = await request
      .post(`/api/friends/${user.username}/all`)
      .set("Cookie", user.cookie)
      .send({ mutual: true, incoming: true });

    expect(res.status).toBe(200);

    expect(res.body.mutual).toEqual([
      expect.objectContaining({
        username: "admin",
        profilePicture: "admin.jpg"
      })
    ]);

    expect(res.body.incoming).toEqual([
      expect.objectContaining({
        username: "basic",
        profilePicture: "basic.jpg"
      })
    ]);

    expect(res.body.message).toBe("Friends fetched.");
  });
});
