import express from "express";
import { z } from "zod";
import User from "../models/User.js";
import { LINK_USED, userOfPasswordLink, verifyLink } from "../utils/links.js";
import { mfaCode, spendCode } from "../utils/mfa.js";
import {
  encryptSecret,
  newRecoveryCodes,
  newSecret,
  otpauthUri
} from "../utils/mfaCrypto.js";
import {
  accountSummary,
  clearMfaStep,
  issueMfaStep,
  issueSession,
  readMfaStep
} from "../utils/session.js";
import { schemas, validate } from "../utils/validate.js";

// Every route here is anonymous to the session check: the step token (a cookie that is not a
// session) is its only credential, and a session never works here.
const router = express.Router();

const STEP_EXPIRED = { message: "This step has expired. Sign in again." };
const codeBody = validate({ body: z.strictObject({ code: mfaCode }) });

/** The account a live step token of type `typ` was issued for, with its second factor, or null. */
async function stepUser(req, typ) {
  const step = readMfaStep(req, typ);
  const user = step && (await User.findById(step.sub).select("+mfa"));
  // The token holds the version it was issued for: a ban or role change since ends it.
  return user && (user.tokenVersion ?? 0) === step.tv ? { user, step } : null;
}

// The sign-in step: a pre-auth token and one code make the session. The token works once: the
// account holds the id of the sign-in it waits on, and the first success removes it.
router.post("/verify", codeBody, async (req, res) => {
  const held = await stepUser(req, "mfa-pending");
  if (!held?.step.jti || held.user.mfa?.pending !== held.step.jti)
    return res.status(403).json(STEP_EXPIRED);
  const { user, step } = held;
  if (!(await spendCode(res, user._id, req.body.code))) return;

  const { modifiedCount } = await User.updateOne(
    { _id: user._id, "mfa.pending": step.jti },
    { $unset: { "mfa.pending": "" } }
  );
  if (modifiedCount !== 1) return res.status(403).json(STEP_EXPIRED);

  clearMfaStep(res);
  issueSession(res, user, undefined, true);
  res.json(accountSummary(user));
});

// The mailed link becomes an enrolment step. It is refused once the account has a confirmed
// second factor, so a link can never replace one.
router.post(
  "/enrol/link",
  validate({ body: schemas.linkToken }),
  async (req, res) => {
    let claims;
    try {
      claims = verifyLink(req.body.token, "mfa-enrol");
    } catch {
      return res.status(400).json({ error: "Invalid or expired token" });
    }
    const user = await userOfPasswordLink(claims, "+mfa");
    if (!user || user.mfa?.enabled)
      return res.status(LINK_USED.status).json(LINK_USED.body);

    issueMfaStep(res, "mfa-enrol", user);
    res.json({ username: user.username });
  }
);

// A candidate secret for the account to scan or type into its authenticator app. It counts only
// once a code from it is confirmed below.
router.post("/enrol", async (req, res) => {
  const held = await stepUser(req, "mfa-enrol");
  if (!held || held.user.mfa?.enabled)
    return res.status(403).json(STEP_EXPIRED);

  const secret = newSecret();
  const { modifiedCount } = await User.updateOne(
    { _id: held.user._id, "mfa.enabled": { $ne: true } },
    {
      $set: { "mfa.secret": encryptSecret(secret) },
      $unset: { "mfa.lastStep": "" }
    }
  );
  if (modifiedCount !== 1) return res.status(403).json(STEP_EXPIRED);
  res.json({ secret, uri: otpauthUri(held.user.username, secret) });
});

// A code from the candidate secret turns the second factor on and shows the recovery codes, once.
router.post("/enrol/confirm", codeBody, async (req, res) => {
  const held = await stepUser(req, "mfa-enrol");
  if (!held?.user.mfa?.secret || held.user.mfa.enabled)
    return res.status(403).json(STEP_EXPIRED);
  if (!(await spendCode(res, held.user._id, req.body.code))) return;

  const { codes, hashes } = newRecoveryCodes();
  const { modifiedCount } = await User.updateOne(
    { _id: held.user._id, "mfa.enabled": { $ne: true } },
    { $set: { "mfa.enabled": true, "mfa.recovery": hashes } }
  );
  if (modifiedCount !== 1) return res.status(403).json(STEP_EXPIRED);

  clearMfaStep(res);
  res.json({ recoveryCodes: codes });
});

export default router;
