import { afterEach, describe, expect, it, vi } from "vitest";
import { spendCode } from "../utils/mfa.js";
import { encryptSecret, recoveryHash } from "../utils/mfaCrypto.js";
import { login, pendingFor, verify } from "./helpers/mfaSteps.js";
import { STAFF_SECRET, createUser } from "./helpers/users.js";

const responseFake = () => {
  const res = { set: vi.fn(), json: vi.fn() };
  res.status = vi.fn(() => res);
  return res;
};

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.JWT_SECRETS;
});

describe("a code for an account with no second factor left to check", () => {
  it.each([
    ["had its factor removed", async () => (await createUser()).id],
    ["no longer exists", async () => "00000000000000000000beef"]
  ])(
    "is refused as wrong and counts toward the lock when the account %s",
    async (_case, accountId) => {
      const id = await accountId();

      for (let attempt = 1; attempt <= 5; attempt++) {
        const res = responseFake();
        expect(await spendCode(res, id, "000000")).toBe(false);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({
          message: "That code is not valid."
        });
      }
      const locked = responseFake();
      expect(await spendCode(locked, id, "000000")).toBe(false);
      expect(locked.status).toHaveBeenCalledWith(429);
    }
  );
});

describe("a recovery code typed without its hyphens", () => {
  it("is not taken for an authenticator code when it starts and ends with six digits", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const admin = await createUser({
      role: "admin",
      mfa: {
        secret: encryptSecret(STAFF_SECRET),
        enabled: true,
        recovery: [recoveryHash("1234-56ab-cd65-4321")]
      }
    });
    // The key the secret was stored under is gone, so only a recovery code can sign in.
    process.env.JWT_SECRETS = "a-newer-key-a-newer-key-a-newer-key-0123";

    const res = await verify(await pendingFor(admin), "123456abcd654321");

    expect(res.status).toBe(200);
  });
});

describe("staff enrolment mail", () => {
  const staffWithoutFactor = (fields) =>
    createUser({ role: "admin", mfa: undefined, ...fields });

  it("is capped per account, so one account's links do not use up another's", async () => {
    const first = await staffWithoutFactor();
    const second = await staffWithoutFactor();
    for (let attempt = 1; attempt <= 3; attempt++) await login(first);

    expect((await login(second)).body.mailSent).toBe(true);
  });

  it("is refused with the advice to verify the address first", async () => {
    const unconfirmed = await staffWithoutFactor({ verified: false });

    const res = await login(unconfirmed);

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/verify your email/i);
  });
});
