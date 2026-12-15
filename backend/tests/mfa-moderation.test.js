import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import User from "../models/User.js";
import { encryptSecret, recoveryHash } from "../utils/mfaCrypto.js";
import { request } from "./helpers/testApp.js";
import { STAFF_SECRET, cookieFor, createUser } from "./helpers/users.js";

// RFC 6238 appendix B (SHA-1, 6 digits) for the staff test secret: [seconds since 1970, code].
const CODE_AT_59 = [59, "287082"];
const CODE_AT_1111111109 = [1111111109, "081804"];
const RECOVERY_CODE = "abcd-efgh-jkmn-pqrs";

const at = (seconds) => vi.setSystemTime(seconds * 1000);

let admin;
let target;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(CODE_AT_59[0]);
  admin = await createUser({
    role: "admin",
    mfa: {
      secret: encryptSecret(STAFF_SECRET),
      enabled: true,
      recovery: [recoveryHash(RECOVERY_CODE)]
    }
  });
  target = await createUser();
});

afterEach(() => vi.useRealTimers());

// The session cookie is signed at the fake time of each call, so a jump of the clock does not end it.
const ban = (path, body) =>
  request
    .post(`/api/profile/${path}`)
    .set("Cookie", cookieFor(admin.user))
    .send({
      bannedUser: target.username,
      reason: "spam",
      unban: false,
      ...body
    });
const promote = (body) =>
  request
    .put(`/api/profile/updaterole/${target.username}`)
    .set("Cookie", cookieFor(admin.user))
    .send({ role: "admin", ...body });
const stored = async () =>
  User.findById(target.id, "role gameBan chatBan").lean();

describe.each([
  ["a game ban", "ban", "gameBan"],
  ["a chat ban", "chatban", "chatBan"]
])("%s", (_, path, flag) => {
  it("is refused without a code, and nothing changes", async () => {
    const res = await ban(path);

    expect(res.status).toBe(400);
    expect((await stored())[flag]).toBe(false);
  });

  it("is refused with a wrong code, and nothing changes", async () => {
    const res = await ban(path, { mfaCode: "000000" });

    expect(res.status).toBe(400);
    expect((await stored())[flag]).toBe(false);
  });

  it("goes through with the code of the moment, and the same code cannot lift it again", async () => {
    const banned = await ban(path, { mfaCode: CODE_AT_59[1] });
    const replayed = await ban(path, { mfaCode: CODE_AT_59[1], unban: true });

    expect(banned.status).toBe(200);
    expect((await stored())[flag]).toBe(true);
    expect(replayed.status).toBe(400);
    expect((await stored())[flag]).toBe(true);
  });

  it("needs a fresh code to be lifted too", async () => {
    expect((await ban(path, { mfaCode: CODE_AT_59[1] })).status).toBe(200);
    at(CODE_AT_1111111109[0]);

    const lifted = await ban(path, {
      mfaCode: CODE_AT_1111111109[1],
      unban: true
    });

    expect(lifted.status).toBe(200);
    expect((await stored())[flag]).toBe(false);
  });
});

describe("a role change", () => {
  it("is refused without a code, and nothing changes", async () => {
    const res = await promote();

    expect(res.status).toBe(400);
    expect((await stored()).role).toBe("user");
  });

  it("is refused with a code that was already used, and nothing changes", async () => {
    await ban("chatban", { mfaCode: CODE_AT_59[1] });

    const res = await promote({ mfaCode: CODE_AT_59[1] });

    expect(res.status).toBe(400);
    expect((await stored()).role).toBe("user");
  });

  it("goes through with the code of the moment", async () => {
    const res = await promote({ mfaCode: CODE_AT_59[1] });

    expect(res.status).toBe(200);
    expect((await stored()).role).toBe("admin");
  });

  it("goes through with an unused recovery code, once", async () => {
    expect((await promote({ mfaCode: RECOVERY_CODE })).status).toBe(200);

    const again = await ban("ban", { mfaCode: RECOVERY_CODE });

    expect(again.status).toBe(400);
    expect((await stored()).gameBan).toBe(false);
  });

  it("is still refused for a role the actor may not grant, and the refusal is not a free guess", async () => {
    const res = await promote({ role: "superadmin", mfaCode: CODE_AT_59[1] });

    expect(res.status).toBe(403);
    expect((await stored()).role).toBe("user");
  });
});

describe("wrong fresh codes", () => {
  it("stop every action of the account after 5 in 10 minutes", async () => {
    for (let attempt = 1; attempt <= 5; attempt++)
      expect((await promote({ mfaCode: "000000" })).status).toBe(400);

    const res = await promote({ mfaCode: CODE_AT_59[1] });

    expect(res.status).toBe(429);
    expect((await stored()).role).toBe("user");
  });
});
