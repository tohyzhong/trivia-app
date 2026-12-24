import { afterEach, describe, expect, it, vi } from "vitest";
import User from "../models/User.js";
import { mfaCookieName, readMfaStep } from "../utils/session.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { login, verify } from "./helpers/mfaSteps.js";
import { request } from "./helpers/testApp.js";
import { createUser, sendWithStaffCode } from "./helpers/users.js";

afterEach(() => vi.unstubAllEnvs());

// The step cookie under its development name, as the response set it.
const stepCookie = (res, name = "mfa") =>
  res.headers["set-cookie"]?.find((c) => c.startsWith(`${name}=`));

const createAdmin = (fields) => createUser({ role: "admin", ...fields });

/** Password step, then the mailed link: the response that hands out the enrolment cookie. */
async function exchangeEnrolmentLink() {
  const admin = await createAdmin({ mfa: undefined });
  await login(admin);
  const token = tokenFromMail(mail.to(admin.email).at(-1));
  return request.post("/api/mfa/enrol/link").send({ token });
}

describe("the second-factor step cookie", () => {
  it.each([
    [
      "a sign-in waiting for its code",
      300,
      async () => login(await createAdmin())
    ],
    ["an enrolment", 1800, exchangeEnrolmentLink]
  ])("is HttpOnly and lasts as long as %s", async (_, seconds, start) => {
    const cookie = stepCookie(await start());

    expect(cookie).toContain(`Max-Age=${seconds};`);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("HttpOnly");
  });

  it("is __Host-mfa in production and Secure", async () => {
    const admin = await createAdmin();
    vi.stubEnv("NODE_ENV", "production");

    const res = await login(admin);

    expect(res.status).toBe(200);
    const cookie = stepCookie(res, "__Host-mfa");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Secure");
    expect(cookie).not.toContain("Domain");
  });

  it("is cleared once the code is accepted", async () => {
    const admin = await createAdmin();
    const pending = stepCookie(await login(admin)).split(";")[0];

    const res = await sendWithStaffCode(admin, (code) => verify(pending, code));

    expect(res.status).toBe(200);
    expect(stepCookie(res)).toMatch(/^mfa=;.*Expires=Thu, 01 Jan 1970/);
  });

  it("lets an account whose sessions were ended before sign in again", async () => {
    const admin = await createAdmin();
    await User.updateOne({ _id: admin.id }, { $set: { tokenVersion: 2 } });
    const pending = stepCookie(await login(admin)).split(";")[0];

    const res = await sendWithStaffCode(admin, (code) => verify(pending, code));

    expect(res.status).toBe(200);
  });

  it("counts only for the step it was issued for", async () => {
    const res = await login(await createAdmin());
    const [name, token] = stepCookie(res).split(";")[0].split("=");
    const req = { cookies: { [name]: token } };

    expect(readMfaStep(req, "mfa-enrol")).toBeNull();
    expect(readMfaStep(req, "mfa-pending")).not.toBeNull();
    expect(readMfaStep({}, "mfa-pending")).toBeNull();
    // A cookie that is no token at all reads as exactly null, like any other refusal.
    expect(
      readMfaStep({ cookies: { [mfaCookieName()]: "garbage" } }, "mfa-pending")
    ).toBeNull();
  });
});
