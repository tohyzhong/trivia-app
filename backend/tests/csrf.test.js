import supertest from "supertest";
import app from "../server.js";
import { DEFAULT_PASSWORD, createUser } from "./helpers/users.js";

const raw = supertest(app);
const PAGE = process.env.FRONTEND_URL;

const login = (headers = {}) =>
  raw
    .post("/api/auth/login")
    .set("Origin", PAGE)
    .set(headers)
    .send({ username: "csrf-player", password: DEFAULT_PASSWORD });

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
});
