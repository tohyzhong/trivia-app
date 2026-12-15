import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

let user;

beforeEach(async () => {
  user = await createUser({ username: "linkuser", verified: false });
});

afterEach(() => vi.unstubAllEnvs());

/** Asks for a password-reset link and returns the token it mailed. */
async function resetToken() {
  const res = await request
    .post("/api/auth/forgotpassword")
    .send({ email: user.email });
  expect(res.status).toBe(200);
  return tokenFromMail(mail.to(user.email).at(-1));
}

const resetWith = (token) =>
  request
    .post("/api/auth/resetpassword")
    .send({ token, password: "Fresh1password" });

describe("links: signing key", () => {
  it("works with only JWT_SECRETS set", async () => {
    vi.stubEnv("JWT_SECRET", undefined);
    vi.stubEnv("JWT_SECRETS", "rotated-key");

    const signup = await request.post("/api/auth/register").send({
      email: "newcomer@example.test",
      username: "newcomer",
      password: "Newcomer1pass"
    });
    expect(signup.status).toBe(201);
    expect((await resetWith(await resetToken())).status).toBe(200);
  });

  it("drops pending links when the signing key rotates", async () => {
    const token = await resetToken();
    vi.stubEnv("JWT_SECRETS", "rotated-key");

    expect((await resetWith(token)).status).toBe(400);
  });
});
