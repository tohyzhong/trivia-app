import jwt from "jsonwebtoken";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import User from "../models/User.js";
import { decryptSecret, isCurrentKey } from "../utils/mfaCrypto.js";
import {
  decryptCookieValue,
  encryptCookieValue,
  mfaCookieName,
  sessionCookieName,
  signSession
} from "../utils/session.js";
import { concurrently } from "./helpers/concurrently.js";
import {
  CODE_AT_59,
  CODE_AT_1111111109,
  CODE_AT_1111111111,
  RECOVERY_CODE,
  createStaffWithRecovery,
  login,
  pendingFor,
  verify
} from "./helpers/mfaSteps.js";
import { request } from "./helpers/testApp.js";
import { STAFF_SECRET, cookieNamed, createUser } from "./helpers/users.js";

const STEP_SECONDS = 30;

const at = (seconds) => vi.setSystemTime(seconds * 1000);

const whoAmI = (cookie) => request.get("/api/auth/me").set("Cookie", cookie);
const storedMfa = async (account) =>
  (await User.findById(account.id).select("+mfa").lean()).mfa;

let admin;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(CODE_AT_59[0]);
  admin = await createStaffWithRecovery();
});

afterEach(() => {
  vi.useRealTimers();
  delete process.env.JWT_SECRETS;
});

describe("a staff password alone", () => {
  it("answers that a code is needed and sets no session cookie", async () => {
    const res = await login(admin);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ mfa: "code" });
    expect(cookieNamed(res, sessionCookieName())).toBeUndefined();
    expect(cookieNamed(res, mfaCookieName())).toBeDefined();
  });

  it("opens nothing: the pre-auth cookie is not a session", async () => {
    const pending = await pendingFor(admin);

    expect((await whoAmI(pending)).body).toEqual({ guest: true });
    expect(
      (await request.get("/api/profile/manage/someone").set("Cookie", pending))
        .status
    ).toBe(401);
  });

  it("is refused as before for a wrong password", async () => {
    const res = await request
      .post("/api/auth/login")
      .send({ username: admin.username, password: "Wrongpass1" });

    expect(res.status).toBe(401);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("is all a user account needs, exactly as before", async () => {
    const player = await createUser();

    const res = await login(player);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      email: player.email,
      verified: true,
      role: "user",
      chatBan: false,
      gameBan: false
    });
    expect(cookieNamed(res, sessionCookieName())).toBeDefined();
    expect(cookieNamed(res, mfaCookieName())).toBeUndefined();
  });
});

describe("the code step", () => {
  it("turns the pre-auth cookie and the RFC 6238 code of the moment into a session that records the second factor", async () => {
    const pending = await pendingFor(admin);

    const res = await verify(pending, CODE_AT_59[1]);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ role: "admin", email: admin.email });
    const session = cookieNamed(res, sessionCookieName());
    expect(jwt.decode(decryptCookieValue(session.split("=")[1]))).toMatchObject(
      {
        typ: "session",
        amr: ["pwd", "mfa"]
      }
    );
    expect((await whoAmI(session)).body.username).toBe(admin.username);
  });

  it("refuses a wrong code and gives no session", async () => {
    const res = await verify(await pendingFor(admin), "000000");

    expect(res.status).toBe(400);
    expect(cookieNamed(res, sessionCookieName())).toBeUndefined();
  });

  it("refuses the code of a step more than one step away", async () => {
    const pending = await pendingFor(admin);
    at(CODE_AT_59[0] + 2 * STEP_SECONDS);

    expect((await verify(pending, CODE_AT_59[1])).status).toBe(400);
  });

  it("works once: the pre-auth cookie cannot be used again after a success", async () => {
    const pending = await pendingFor(admin);
    expect((await verify(pending, CODE_AT_59[1])).status).toBe(200);

    const again = await verify(pending, RECOVERY_CODE);

    expect(again.status).toBe(403);
    expect((await storedMfa(admin)).recovery).toHaveLength(1);
  });

  it("ends 5 minutes after the password step", async () => {
    const pending = await pendingFor(admin);

    at(CODE_AT_59[0] + 299);
    expect((await verify(pending, "000000")).status).toBe(400);
    at(CODE_AT_59[0] + 301);
    expect((await verify(pending, CODE_AT_59[1])).status).toBe(403);
  });

  it("is replaced by a newer password step: only the latest cookie works", async () => {
    const first = await pendingFor(admin);
    const second = await pendingFor(admin);

    expect((await verify(first, CODE_AT_59[1])).status).toBe(403);
    expect((await verify(second, CODE_AT_59[1])).status).toBe(200);
  });

  it("needs a pre-auth cookie at all", async () => {
    const res = await request
      .post("/api/mfa/verify")
      .send({ code: CODE_AT_59[1] });

    expect(res.status).toBe(403);
  });

  it("ends when the account's sessions were revoked since the password step", async () => {
    const pending = await pendingFor(admin);
    await User.updateOne({ _id: admin.id }, { $inc: { tokenVersion: 1 } });

    expect((await verify(pending, CODE_AT_59[1])).status).toBe(403);
  });

  it("gives a session to only one of two parallel requests with the same code", async () => {
    const pending = await pendingFor(admin);

    const results = await concurrently(2, () => verify(pending, CODE_AT_59[1]));

    const statuses = results.map((res) => res.status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(
      statuses.filter((status) => [400, 403].includes(status))
    ).toHaveLength(1);
  });
});

describe("a code that was already used", () => {
  it("is refused in the same step, even on a new sign-in", async () => {
    expect((await verify(await pendingFor(admin), CODE_AT_59[1])).status).toBe(
      200
    );

    const replay = await verify(await pendingFor(admin), CODE_AT_59[1]);

    expect(replay.status).toBe(400);
  });

  it("is refused a step later, while it is still inside the tolerance", async () => {
    expect((await verify(await pendingFor(admin), CODE_AT_59[1])).status).toBe(
      200
    );
    at(CODE_AT_59[0] + STEP_SECONDS);

    const replay = await verify(await pendingFor(admin), CODE_AT_59[1]);

    expect(replay.status).toBe(400);
  });

  it("is refused when the account already accepted the code of a later step", async () => {
    at(CODE_AT_1111111111[0]);
    expect(
      (await verify(await pendingFor(admin), CODE_AT_1111111111[1])).status
    ).toBe(200);

    // The previous step's code is still inside the tolerance, but older than the last one taken.
    const older = await verify(await pendingFor(admin), CODE_AT_1111111109[1]);

    expect(older.status).toBe(400);
  });

  it("does not stop the code of the next step", async () => {
    at(CODE_AT_1111111109[0]);
    expect(
      (await verify(await pendingFor(admin), CODE_AT_1111111109[1])).status
    ).toBe(200);

    at(CODE_AT_1111111111[0]);
    expect(
      (await verify(await pendingFor(admin), CODE_AT_1111111111[1])).status
    ).toBe(200);
  });
});

describe("wrong codes", () => {
  it("stop every attempt on the account after 5 in 10 minutes, a correct code included", async () => {
    const pending = await pendingFor(admin);
    for (let attempt = 1; attempt <= 5; attempt++)
      expect((await verify(pending, "000000")).status).toBe(400);

    const sixth = await verify(pending, "000000");
    const correct = await verify(pending, CODE_AT_59[1]);

    expect(sixth.status).toBe(429);
    expect(Number(sixth.headers["retry-after"])).toBeGreaterThan(0);
    expect(correct.status).toBe(429);
    expect(cookieNamed(correct, sessionCookieName())).toBeUndefined();
  });

  it("are counted per account across sign-ins", async () => {
    const first = await pendingFor(admin);
    for (let attempt = 1; attempt <= 3; attempt++)
      await verify(first, "000000");
    const second = await pendingFor(admin);
    for (let attempt = 4; attempt <= 5; attempt++)
      expect((await verify(second, "000000")).status).toBe(400);

    expect((await verify(second, "000000")).status).toBe(429);
  });

  it("do not count against another account", async () => {
    const other = await createUser({ role: "superadmin" });
    const pending = await pendingFor(admin);
    for (let attempt = 1; attempt <= 6; attempt++)
      await verify(pending, "000000");

    expect((await verify(await pendingFor(other), CODE_AT_59[1])).status).toBe(
      200
    );
  });
});

describe("a recovery code", () => {
  it("signs in once, however it is typed", async () => {
    const first = await verify(await pendingFor(admin), "ABCD EFGH JKMN PQRS");
    const second = await verify(await pendingFor(admin), RECOVERY_CODE);

    expect(first.status).toBe(200);
    expect(cookieNamed(first, sessionCookieName())).toBeDefined();
    expect(second.status).toBe(400);
    expect((await storedMfa(admin)).recovery).toEqual([]);
  });

  it("is refused when it is not one of the account's", async () => {
    const res = await verify(await pendingFor(admin), "zzzz-zzzz-zzzz-zzzz");

    expect(res.status).toBe(400);
  });
});

describe("a staff session", () => {
  const sessionFor = (account, mfa) =>
    `${sessionCookieName()}=${encryptCookieValue(signSession({ _id: account.id, tokenVersion: 0 }, undefined, mfa))}`;

  it("without the second factor is refused, so one from before it existed signs out", async () => {
    expect((await whoAmI(sessionFor(admin, false))).status).toBe(401);
    expect((await whoAmI(sessionFor(admin, true))).body.guest).toBe(false);
  });

  it("keeps the second factor when it is renewed", async () => {
    const cookie = sessionFor(admin, true);
    vi.setSystemTime(Date.now() + 13 * 3600 * 1000);

    const res = await whoAmI(cookie);

    expect(res.status).toBe(200);
    const renewed = cookieNamed(res, sessionCookieName());
    expect(jwt.decode(decryptCookieValue(renewed.split("=")[1])).amr).toEqual([
      "pwd",
      "mfa"
    ]);
  });

  it("is not needed for a user account", async () => {
    const player = await createUser();

    expect((await whoAmI(sessionFor(player, false))).body.guest).toBe(false);
  });
});

describe("the stored secret", () => {
  it("never appears in what the API sends back", async () => {
    const session = cookieNamed(
      await verify(await pendingFor(admin), CODE_AT_59[1]),
      sessionCookieName()
    );
    const { secret } = await storedMfa(admin);

    const bodies = JSON.stringify([
      (await whoAmI(session)).body,
      (
        await request
          .get(`/api/profile/${admin.username}`)
          .set("Cookie", session)
      ).body,
      (
        await request
          .get(`/api/profile/manage/${admin.username}`)
          .set("Cookie", session)
      ).body
    ]);

    expect(bodies).not.toContain(secret);
    expect(bodies).not.toContain("mfa");
  });

  it("is re-encrypted under the newest key after a rotation, and the account still signs in", async () => {
    const before = (await storedMfa(admin)).secret;
    process.env.JWT_SECRETS = `rotated-in-key-rotated-in-key-0123,${process.env.JWT_SECRET}`;
    expect(isCurrentKey(before)).toBe(false);

    const res = await verify(await pendingFor(admin), CODE_AT_59[1]);

    expect(res.status).toBe(200);
    const after = (await storedMfa(admin)).secret;
    expect(isCurrentKey(after)).toBe(true);
    expect(decryptSecret(after)).toBe(STAFF_SECRET);
  });
});
