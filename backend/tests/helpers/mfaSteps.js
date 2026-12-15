import { expect } from "vitest";
import { encryptSecret, recoveryHash } from "../../utils/mfaCrypto.js";
import { mfaCookieName } from "../../utils/session.js";
import { request } from "./testApp.js";
import { STAFF_SECRET, cookieNamed, createUser } from "./users.js";

// RFC 6238 appendix B, SHA-1, 6 digits, for the secret "12345678901234567890" every staff test
// account holds: [seconds since 1970, the code valid then]. The last two are adjacent steps.
export const CODE_AT_59 = [59, "287082"];
export const CODE_AT_1111111109 = [1111111109, "081804"];
export const CODE_AT_1111111111 = [1111111111, "050471"];
export const RECOVERY_CODE = "abcd-efgh-jkmn-pqrs";

export const login = (account) =>
  request
    .post("/api/auth/login")
    .send({ username: account.username, password: account.password });

export const verify = (cookie, code) =>
  request.post("/api/mfa/verify").set("Cookie", cookie).send({ code });

/** The password step done at the current time: the pre-auth cookie of the account. */
export async function pendingFor(account) {
  const res = await login(account);
  expect(res.status).toBe(200);
  return cookieNamed(res, mfaCookieName());
}

/** A staff account with a confirmed second factor and one unused recovery code. */
export const createStaffWithRecovery = () =>
  createUser({
    role: "admin",
    mfa: {
      secret: encryptSecret(STAFF_SECRET),
      enabled: true,
      recovery: [recoveryHash(RECOVERY_CODE)]
    }
  });
