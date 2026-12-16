import { createHash } from "node:crypto";
import { generateSync } from "otplib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import User from "../models/User.js";
import { signLink } from "../utils/links.js";
import { mfaCookieName, sessionCookieName } from "../utils/session.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { cookieNamed, createUser } from "./helpers/users.js";

const STEP_SECONDS = 30;
const RECOVERY_FORMAT =
  /^[0-9a-hjkmnp-tv-z]{4}-[0-9a-hjkmnp-tv-z]{4}-[0-9a-hjkmnp-tv-z]{4}-[0-9a-hjkmnp-tv-z]{4}$/;

const login = (account) =>
  request
    .post("/api/auth/login")
    .send({ username: account.username, password: account.password });
const post = (path, cookie, body = {}) =>
  request
    .post(path)
    .set("Cookie", cookie ?? "")
    .send(body);
const storedMfa = async (account) =>
  (await User.findById(account.id).select("+mfa").lean()).mfa;

let admin;

beforeEach(async () => {
  admin = await createUser({ role: "admin", mfa: undefined });
});

afterEach(() => vi.useRealTimers());

/** Password step, then the mailed link: the enrolment cookie of the account. */
async function enrolmentStep() {
  await login(admin);
  const token = tokenFromMail(mail.to(admin.email).at(-1));
  const res = await post("/api/mfa/enrol/link", undefined, { token });
  expect(res.status).toBe(200);
  return cookieNamed(res, mfaCookieName());
}

describe("a staff account without a second factor", () => {
  it("is mailed an enrolment link at its address and given no cookie at all", async () => {
    const res = await login(admin);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ mfa: "enrol", mailSent: true });
    expect(res.headers["set-cookie"]).toBeUndefined();
    const [message] = mail.to(admin.email);
    expect(message.subject).toBe("Set up your authenticator app");
    expect(message.html).toContain("/auth/mfa-enrol#token=");
  });

  it("is never enrolled on its password alone, nor by another staff member's session", async () => {
    await login(admin);
    const colleague = await createUser({ role: "admin" });

    for (const path of ["/api/mfa/enrol", "/api/mfa/enrol/confirm"]) {
      expect((await post(path, undefined, { code: "123456" })).status).toBe(
        403
      );
      expect(
        (await post(path, colleague.cookie, { code: "123456" })).status
      ).toBe(403);
    }
    expect(await storedMfa(admin)).toBeUndefined();
  });

  it("is refused a link when its address is not confirmed, and no mail is sent", async () => {
    const unconfirmed = await createUser({
      role: "admin",
      verified: false,
      mfa: undefined
    });

    const res = await login(unconfirmed);

    expect(res.status).toBe(403);
    expect(mail.to(unconfirmed.email)).toHaveLength(0);
  });

  it("is mailed at most 3 links an hour", async () => {
    for (let attempt = 1; attempt <= 3; attempt++)
      expect((await login(admin)).body.mailSent).toBe(true);

    const fourth = await login(admin);

    expect(fourth.status).toBe(200);
    expect(fourth.body.mailSent).toBe(false);
    expect(mail.to(admin.email)).toHaveLength(3);
  });
});

describe("the enrolment link", () => {
  it("becomes an enrolment cookie that opens only the second-factor routes", async () => {
    const step = await enrolmentStep();

    expect(
      (await request.get("/api/auth/me").set("Cookie", step)).body
    ).toEqual({ guest: true });
    expect(
      (await request.get(`/api/profile/${admin.username}`).set("Cookie", step))
        .status
    ).toBe(401);
    expect((await post("/api/mfa/enrol", step)).status).toBe(200);
  });

  it.each([
    ["not a token", () => "garbage"],
    [
      "a link made for another purpose",
      () => signLink("verify", { sub: admin.id, email: admin.email }, "30m")
    ]
  ])("is refused as %s", async (_, token) => {
    const res = await post("/api/mfa/enrol/link", undefined, {
      token: token()
    });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid or expired token" });
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it.each([
    ["password", { password: "a-different-stored-password-hash" }],
    ["email", { email: "changed@example.test" }]
  ])(
    "stops working once the %s it was issued for changes",
    async (_, change) => {
      await login(admin);
      const token = tokenFromMail(mail.to(admin.email)[0]);
      await User.updateOne({ _id: admin.id }, { $set: change });

      const res = await post("/api/mfa/enrol/link", undefined, { token });

      expect(res.status).toBe(400);
      expect(res.headers["set-cookie"]).toBeUndefined();
    }
  );

  it("ends 30 minutes after it was exchanged", async () => {
    const step = await enrolmentStep();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 31 * 60 * 1000);

    expect((await post("/api/mfa/enrol", step)).status).toBe(403);
  });
});

describe("enrolling", () => {
  it("shows a new secret and its otpauth URI, held only encrypted and not yet in force", async () => {
    const step = await enrolmentStep();

    const res = await post("/api/mfa/enrol", step);

    expect(res.status).toBe(200);
    expect(res.body.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(res.body.uri).toBe(
      `otpauth://totp/The%20Rizz%20Quiz:${admin.username}?secret=${res.body.secret}&issuer=The%20Rizz%20Quiz`
    );
    const stored = await storedMfa(admin);
    expect(stored.secret).not.toContain(res.body.secret);
    expect(stored.enabled).not.toBe(true);
  });

  it("needs a code from the secret before it counts, and refuses a wrong one", async () => {
    const step = await enrolmentStep();
    await post("/api/mfa/enrol", step);

    const res = await post("/api/mfa/enrol/confirm", step, { code: "000000" });

    expect(res.status).toBe(400);
    expect((await storedMfa(admin)).enabled).not.toBe(true);
  });

  it("cannot be confirmed before a secret was shown", async () => {
    const step = await enrolmentStep();

    expect(
      (await post("/api/mfa/enrol/confirm", step, { code: "123456" })).status
    ).toBe(403);
  });

  it("shows 10 recovery codes once, stores only their hashes, and gives no session", async () => {
    const step = await enrolmentStep();
    const { body: shown } = await post("/api/mfa/enrol", step);
    const code = generateSync({ secret: shown.secret });

    const res = await post("/api/mfa/enrol/confirm", step, { code });

    expect(res.status).toBe(200);
    expect(res.body.recoveryCodes).toHaveLength(10);
    for (const recovery of res.body.recoveryCodes)
      expect(recovery).toMatch(RECOVERY_FORMAT);
    expect(cookieNamed(res, sessionCookieName())).toBeUndefined();
    const stored = await storedMfa(admin);
    expect(stored.enabled).toBe(true);
    expect(stored.recovery.sort()).toEqual(
      res.body.recoveryCodes
        .map((recovery) =>
          createHash("sha256")
            .update(recovery.replaceAll("-", ""))
            .digest("hex")
        )
        .sort()
    );
    expect(JSON.stringify(stored)).not.toContain(res.body.recoveryCodes[0]);
    expect((await post("/api/mfa/enrol/confirm", step, { code })).status).toBe(
      403
    );
  });

  it("ends the link and leads on to the two-step sign-in with the new secret", async () => {
    const step = await enrolmentStep();
    const link = tokenFromMail(mail.to(admin.email)[0]);
    const { body: shown } = await post("/api/mfa/enrol", step);
    await post("/api/mfa/enrol/confirm", step, {
      code: generateSync({ secret: shown.secret })
    });

    expect(
      (await post("/api/mfa/enrol/link", undefined, { token: link })).status
    ).toBe(400);
    expect((await post("/api/mfa/enrol", step)).status).toBe(403);

    const signIn = await login(admin);
    expect(signIn.body).toEqual({ mfa: "code" });
    const next = generateSync({
      secret: shown.secret,
      epoch: Math.floor(Date.now() / 1000) + STEP_SECONDS
    });
    const done = await post(
      "/api/mfa/verify",
      cookieNamed(signIn, mfaCookieName()),
      {
        code: next
      }
    );
    expect(done.status).toBe(200);
    expect(cookieNamed(done, sessionCookieName())).toBeDefined();
  });
});
