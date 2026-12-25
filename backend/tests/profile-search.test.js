import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testApp.js";
import { createUser, seedRoleUsers } from "./helpers/users.js";

let cookie;

beforeEach(async () => {
  // A superadmin searches; the role users are the names it can find.
  ({ cookie } = await createUser({ username: "testuser", role: "superadmin" }));
  await seedRoleUsers();
});

describe("GET /search-profiles", () => {
  it("should return 401 if not authenticated", async () => {
    const res = await request.get("/api/profile/search-profiles?query=test");

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Not authenticated");
  });

  const search = (query) =>
    request
      .get("/api/profile/search-profiles")
      .query(query)
      .set("Cookie", cookie);

  it("should return usernames that start with the query, whatever its case", async () => {
    const res = await search({ query: "ADMIN_" });

    expect(res.status).toBe(200);
    // The name alone: the database id of an account is not for other players.
    expect(res.body).toEqual([{ username: "admin_user" }]);
  });

  it.each(["(", ".*", "[", "\\", "a|b"])(
    "should treat %j as plain text",
    async (query) => {
      const res = await search({ query });

      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    }
  );

  it("should answer at most 10 names", async () => {
    await Promise.all(
      Array.from({ length: 12 }, (_, i) => createUser({ username: `zed${i}` }))
    );

    const res = await search({ query: "zed" });

    expect(res.body).toHaveLength(10);
  });

  it.each([
    ["a query longer than a username", { query: "a".repeat(33) }],
    ["a repeated query", { query: ["a", "b"] }]
  ])("should answer 400 for %s", async (_name, query) => {
    const res = await search(query);

    expect(res.status).toBe(400);
  });

  it("should return empty array if query is missing", async () => {
    const res = await request
      .get("/api/profile/search-profiles")
      .set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});
