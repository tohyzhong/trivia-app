import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CODE_AT_59,
  RECOVERY_CODE,
  createStaffWithRecovery,
  pendingFor,
  verify
} from "./helpers/mfaSteps.js";
import { request } from "./helpers/testApp.js";
import { cookieNamed } from "./helpers/users.js";
import { sessionCookieName } from "../utils/session.js";

const REPLAY_MESSAGE = "That code was already used. Wait for the next one.";
const UNREADABLE_MESSAGE =
  "Your authenticator cannot be checked right now. Use a recovery code, or ask for a reset.";

let admin;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(CODE_AT_59[0] * 1000);
  admin = await createStaffWithRecovery();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete process.env.JWT_SECRETS;
});

describe("a code that was already used", () => {
  it("is answered with its own message and never counts toward the lock", async () => {
    expect((await verify(await pendingFor(admin), CODE_AT_59[1])).status).toBe(
      200
    );
    const pending = await pendingFor(admin);

    for (let attempt = 1; attempt <= 8; attempt++) {
      const replay = await verify(pending, CODE_AT_59[1]);
      expect(replay.status).toBe(400);
      expect(replay.body.message).toBe(REPLAY_MESSAGE);
    }

    // The lock did not move: it still takes five wrong codes.
    for (let attempt = 1; attempt <= 5; attempt++)
      expect((await verify(pending, "000000")).status).toBe(400);
    expect((await verify(pending, "000000")).status).toBe(429);
  });

  it("is told apart from a wrong code", async () => {
    const pending = await pendingFor(admin);
    expect((await verify(pending, CODE_AT_59[1])).status).toBe(200);

    const wrong = await verify(await pendingFor(admin), "000000");

    expect(wrong.body.message).toBe("That code is not valid.");
  });
});

describe("a secret whose key is no longer configured", () => {
  beforeEach(() => {
    // The session key the secret was stored under is gone from the list.
    process.env.JWT_SECRETS = "a-newer-key-a-newer-key-a-newer-key-0123";
  });

  it("still signs in with a recovery code", async () => {
    const res = await verify(await pendingFor(admin), RECOVERY_CODE);

    expect(res.status).toBe(200);
    expect(cookieNamed(res, sessionCookieName())).toBeDefined();
  });

  it("answers a code with one clear message, logs the account, and does not count it", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const pending = await pendingFor(admin);

    for (let attempt = 1; attempt <= 7; attempt++) {
      const res = await verify(pending, CODE_AT_59[1]);
      expect(res.status).toBe(400);
      expect(res.body.message).toBe(UNREADABLE_MESSAGE);
    }

    expect(logged).toHaveBeenCalledWith(expect.stringContaining(admin.id));
    // Nothing above counted: the recovery code is still accepted, not locked out.
    expect((await verify(pending, RECOVERY_CODE)).status).toBe(200);
  });

  it("still counts a wrong recovery code", async () => {
    const pending = await pendingFor(admin);
    for (let attempt = 1; attempt <= 5; attempt++)
      expect((await verify(pending, "zzzz-zzzz-zzzz-zzzz")).status).toBe(400);

    expect((await verify(pending, RECOVERY_CODE)).status).toBe(429);
  });
});

describe("the second-factor routes", () => {
  it("answer 429 once an address made 20 calls in 15 minutes, all four routes counted together", async () => {
    for (let call = 1; call <= 10; call++) {
      expect(
        (await request.post("/api/mfa/enrol/link").send({ token: "garbage" }))
          .status
      ).toBe(400);
      const step = call % 2 ? "/api/mfa/enrol" : "/api/mfa/enrol/confirm";
      const res = await request.post(step).send({ code: "000000" });
      expect(res.status).toBe(403);
    }

    const over = await request
      .post("/api/mfa/enrol/link")
      .send({ token: "garbage" });
    const verifyToo = await request
      .post("/api/mfa/verify")
      .send({ code: "000000" });

    expect(over.status).toBe(429);
    expect(Number(over.headers["retry-after"])).toBeGreaterThan(0);
    expect(verifyToo.status).toBe(429);
  });
});
