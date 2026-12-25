import { afterEach, describe, expect, it, vi } from "vitest";
import { resetLimits } from "../utils/limits.js";
import { jpeg, sha256, upload } from "./helpers/pictures.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const uploaded = async () => {
  const player = await createUser();
  const res = await upload("profile", player, jpeg(16, 16), "image/jpeg");
  return res.body.picture;
};

afterEach(() => vi.unstubAllEnvs());

describe("GET /api/pictures/<hash>.webp", () => {
  // A leaderboard asks for hundreds of pictures at once.
  it("has its own budget per address and uses none of the API's", async () => {
    const path = await uploaded();
    // A hundredth of the limits: 30 pictures and 6 other requests.
    vi.stubEnv("RATE_LIMIT_FACTOR", "0.01");
    resetLimits();

    const statuses = [];
    for (let i = 0; i < 31; i++)
      statuses.push((await request.get(path)).status);

    expect(statuses).toEqual([...Array(30).fill(200), 429]);
    expect((await request.get("/api/auth/me")).status).toBe(200);
  });

  // Only a read of the public spelling skips the API's limit; any other request is counted.
  it.each([
    [
      "an upper-case spelling of the path",
      "get",
      (path) => path.replace("pictures", "PICTURES")
    ],
    [
      "the path under another one",
      "get",
      (path) => path.replace("/api/", "/api/x/")
    ],
    ["a path below a picture", "get", (path) => `${path}/x`],
    ["a write to a picture's path", "post", (path) => path]
  ])("counts %s against the API's budget", async (_name, method, spelling) => {
    const path = spelling(await uploaded());
    vi.stubEnv("RATE_LIMIT_FACTOR", "0.01");
    resetLimits();

    const statuses = [];
    for (let i = 0; i < 7; i++)
      statuses.push((await request[method](path)).status);

    expect(statuses).toEqual([...Array(6).fill(401), 429]);
  });

  it("serves the stored bytes to anyone, cacheable and inert", async () => {
    const path = await uploaded();

    const res = await request.get(path).unset("Origin");

    expect(res.status).toBe(200);
    expect(`/api/pictures/${sha256(res.body)}.webp`).toBe(path);
    expect(res.headers).toMatchObject({
      "content-type": "image/webp",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'",
      "cache-control": "public, max-age=31536000, immutable",
      "cross-origin-resource-policy": "cross-origin"
    });
  });

  it.each([
    ["an unknown hash", `${"0".repeat(64)}.webp`],
    ["a short hash", "abc.webp"],
    ["an upper-case hash", `${"A".repeat(64)}.webp`],
    ["no extension", "0".repeat(64)],
    ["another extension", `${"0".repeat(64)}.png`],
    ["an operator", "%24ne.webp"]
  ])("answers 404, never cached, for %s", async (_name, file) => {
    await uploaded();

    const res = await request.get(`/api/pictures/${file}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Picture not found." });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["cross-origin-resource-policy"]).toBe("same-site");
  });
});

describe("the old address route", () => {
  it("is gone", async () => {
    const player = await createUser();

    const res = await request
      .post("/api/settings/update-profile-picture")
      .set("Cookie", player.cookie)
      .send({
        username: player.username,
        profilePictureUrl: "https://i.imgur.com/a.png"
      });

    expect(res.status).toBe(404);
  });
});
