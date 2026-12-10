import { generateSync } from "otplib";
import { afterEach, describe, expect, it, vi } from "vitest";
import User from "../models/User.js";
import { signBoundLink } from "../utils/links.js";
import { mfaCookieName, sessionCookieName } from "../utils/session.js";
import {
  RECOVERY_CODE,
  createStaffWithRecovery,
  pendingFor,
  verify
} from "./helpers/mfaSteps.js";
import { request } from "./helpers/testApp.js";
import { cookieNamed, createUser } from "./helpers/users.js";

const post = (path, cookie, body = {}) =>
  request.post(path).set("Cookie", cookie).send(body);

/** A staff account without a second factor, and the answer to opening its enrolment link. */
async function openedEnrolLink() {
  const admin = await createUser({ role: "admin", mfa: undefined });
  const res = await request
    .post("/api/mfa/enrol/link")
    .send({ token: signBoundLink("mfa-enrol", admin.user, "30m") });
  return { admin, res, step: cookieNamed(res, mfaCookieName()) };
}

/** Runs `during` once, right before the first account update that `matches` reaches the database. */
function beforeAccountWrite(matches, during) {
  const updateOne = User.updateOne.bind(User);
  let pending = true;
  vi.spyOn(User, "updateOne").mockImplementation(async (...args) => {
    if (pending && matches(args[1])) {
      pending = false;
      await during();
    }
    return updateOne(...args);
  });
}

const changeStored = (account, update) =>
  User.collection.updateOne({ _id: account.user._id }, update);

const storedMfa = async (account) =>
  (await User.findById(account.id).select("+mfa").lean()).mfa;

/** The header that removes the step cookie from the browser. */
const removedStepCookie = () => `${mfaCookieName()}=`;

afterEach(() => vi.restoreAllMocks());

describe("the sign-in code step", () => {
  it("removes the step cookie once it has given a session", async () => {
    const admin = await createStaffWithRecovery();

    const res = await verify(await pendingFor(admin), RECOVERY_CODE);

    expect(res.status).toBe(200);
    expect(cookieNamed(res, mfaCookieName())).toBe(removedStepCookie());
  });

  it("gives no session when the sign-in is used up while its code is checked", async () => {
    const admin = await createStaffWithRecovery();
    const pending = await pendingFor(admin);
    beforeAccountWrite(
      (update) => update.$unset?.["mfa.pending"] !== undefined,
      () => changeStored(admin, { $unset: { "mfa.pending": "" } })
    );

    const res = await verify(pending, RECOVERY_CODE);

    expect(res.status).toBe(403);
    expect(cookieNamed(res, sessionCookieName())).toBeUndefined();
  });

  it("answers that the step expired when the account no longer has a second factor", async () => {
    const admin = await createStaffWithRecovery();
    const pending = await pendingFor(admin);
    await changeStored(admin, { $unset: { mfa: "" } });

    const res = await verify(pending, RECOVERY_CODE);

    expect(res.status).toBe(403);
  });
});

describe("the enrolment steps", () => {
  it("answers an opened link with the account name and nothing else", async () => {
    const { admin, res } = await openedEnrolLink();

    expect(res.body).toEqual({ username: admin.username });
  });

  it("keeps the secret of a factor confirmed while a new one is being issued", async () => {
    const { admin, step } = await openedEnrolLink();
    beforeAccountWrite(
      (update) => update.$set?.["mfa.secret"] !== undefined,
      () =>
        changeStored(admin, {
          $set: { mfa: { secret: "confirmed-elsewhere", enabled: true } }
        })
    );

    const res = await post("/api/mfa/enrol", step);

    expect(res.status).toBe(403);
    expect(res.body.secret).toBeUndefined();
    expect((await storedMfa(admin)).secret).toBe("confirmed-elsewhere");
  });

  it("keeps the recovery codes of a factor confirmed while this confirmation runs", async () => {
    const { admin, step } = await openedEnrolLink();
    const { body } = await post("/api/mfa/enrol", step);
    beforeAccountWrite(
      (update) => update.$set?.["mfa.recovery"] !== undefined,
      () =>
        changeStored(admin, {
          $set: { "mfa.enabled": true, "mfa.recovery": ["issued-first"] }
        })
    );

    const res = await post("/api/mfa/enrol/confirm", step, {
      code: generateSync({ secret: body.secret })
    });

    expect(res.status).toBe(403);
    expect(res.body.recoveryCodes).toBeUndefined();
    expect((await storedMfa(admin)).recovery).toEqual(["issued-first"]);
  });

  it("accepts codes of a new secret whatever step an earlier one last accepted, then removes the step cookie", async () => {
    const { admin, step } = await openedEnrolLink();
    const laterStep = Math.floor(Date.now() / 30_000) + 1000;
    await changeStored(admin, { $set: { mfa: { lastStep: laterStep } } });
    const { body } = await post("/api/mfa/enrol", step);

    const res = await post("/api/mfa/enrol/confirm", step, {
      code: generateSync({ secret: body.secret })
    });

    expect(res.status).toBe(200);
    expect(cookieNamed(res, mfaCookieName())).toBe(removedStepCookie());
  });
});
