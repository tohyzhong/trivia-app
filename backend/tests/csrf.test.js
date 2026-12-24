import { afterEach, vi } from "vitest";
import supertest from "supertest";
import app from "../server.js";
import { signSession } from "../utils/session.js";
import { request } from "./helpers/testApp.js";
import { DEFAULT_PASSWORD, createUser } from "./helpers/users.js";

const raw = supertest(app);
const PAGE = process.env.FRONTEND_URL;

const login = (headers = {}) =>
  raw
    .post("/api/auth/login")
    .set("Origin", PAGE)
    .set(headers)
    .send({ username: "csrf-player", password: DEFAULT_PASSWORD });

afterEach(() => vi.unstubAllEnvs());

describe("CSRF protection", () => {
  it("refuses a write with no CSRF token", async () => {
    await createUser({ username: "csrf-player" });
    expect((await login()).status).toBe(403);
  });

  it("refuses a write whose header does not match the cookie", async () => {
    await createUser({ username: "csrf-player" });
    expect(
      (
        await login({
          Cookie: "csrfToken=some-token",
          "x-csrf-token": "another-token"
        })
      ).status
    ).toBe(403);
  });

  it("refuses a write whose CSRF cookie is JSON-encoded, not a 500", async () => {
    await createUser({ username: "csrf-player" });
    const res = await login({
      Cookie: "csrfToken=j:{}",
      "x-csrf-token": "{}"
    });
    expect(res.status).toBe(403);
  });

  it("issues a fresh token when the existing CSRF cookie is not a string", async () => {
    const res = await raw
      .get("/api/csrf-token")
      .set("Origin", PAGE)
      .set("Cookie", "csrfToken=j:{}");

    expect(res.status).toBe(200);
    expect(typeof res.body.csrfToken).toBe("string");
    expect(res.body.csrfToken.length).toBeGreaterThan(0);
    const cookies = (res.headers["set-cookie"] ?? []).filter((c) =>
      c.startsWith("csrfToken=")
    );
    expect(cookies).toHaveLength(1);
    expect(res.body.csrfToken).toBe(cookies[0].split(";")[0].split("=")[1]);
  });

  it("issues a token on a safe request and accepts a matching header", async () => {
    await createUser({ username: "csrf-player" });

    const issued = await raw.get("/api/csrf-token").set("Origin", PAGE);
    expect(issued.status).toBe(200);
    const cookie = issued.headers["set-cookie"]?.find((c) =>
      c.startsWith("csrfToken=")
    );
    expect(cookie).toBeDefined();
    const token = cookie.split(";")[0].split("=")[1];

    expect(
      (await login({ Cookie: `csrfToken=${token}`, "x-csrf-token": token }))
        .status
    ).toBe(200);
  });

  it("sets exactly one csrfToken cookie on a first visit, matching the body", async () => {
    const res = await raw.get("/api/csrf-token").set("Origin", PAGE);

    expect(res.status).toBe(200);
    const cookies = (res.headers["set-cookie"] ?? []).filter((c) =>
      c.startsWith("csrfToken=")
    );
    expect(cookies).toHaveLength(1);
    expect(res.body.csrfToken).toBe(cookies[0].split(";")[0].split("=")[1]);
  });

  it("sets no csrfToken cookie when one already exists", async () => {
    const res = await raw
      .get("/api/csrf-token")
      .set("Origin", PAGE)
      .set("Cookie", "csrfToken=existing-token");

    expect(res.status).toBe(200);
    expect(res.body.csrfToken).toBe("existing-token");
    expect(
      (res.headers["set-cookie"] ?? []).filter((c) =>
        c.startsWith("csrfToken=")
      )
    ).toHaveLength(0);
  });

  it("lets the signed webhook reach its handler without a CSRF token", async () => {
    const res = await raw
      .post("/api/shop/webhook")
      .set("Content-Type", "application/json")
      .set("stripe-signature", "invalid")
      .send("{}");

    expect(res.status).toBe(400);
    expect(res.text).toContain("Invalid webhook signature");
  });

  it("sends a helper write without throwing when the token route is rate-limited", async () => {
    vi.stubEnv("RATE_LIMIT_FACTOR", "0.01");
    // Exhaust the per-address allowance so the helper's token fetch is refused.
    for (let i = 0; i < 8; i++)
      await raw.get("/api/auth/me").set("Origin", PAGE);

    const res = await request
      .post("/api/shop/webhook")
      .set("stripe-signature", "invalid")
      .send("{}");

    expect(res.status).toBe(400);
    expect(res.text).toContain("Invalid webhook signature");
  });

  it("refuses a valid but cleartext session cookie", async () => {
    const { user } = await createUser();

    const res = await raw
      .get("/api/auth/me")
      .set("Cookie", `token=${signSession(user)}`);

    expect(res.status).toBe(401);
  });
});
