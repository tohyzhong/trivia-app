import { randomUUID } from "node:crypto";
import { z } from "zod";
import User from "../models/User.js";
import { tooManyRequests } from "./http.js";
import { signBoundLink } from "./links.js";
import { HOUR, hit, unhit } from "./limits.js";
import { mailer } from "./mail.js";
import { mfaEnrolLink } from "./mailTemplates.js";
import {
  decryptSecret,
  encryptSecret,
  isCurrentKey,
  matchStep,
  recoveryHash
} from "./mfaCrypto.js";
import { issueMfaStep } from "./session.js";

const WRONG_CODE_LIMIT = 5;
const WRONG_CODE_WINDOW = 10 * 60 * 1000;
const ENROL_MAILS_PER_HOUR = 3;

const BAD_CODE = { message: "That code is not valid." };

// What a refused code is answered with: only a wrong one is a guess.
const REFUSALS = {
  wrong: BAD_CODE,
  replay: { message: "That code was already used. Wait for the next one." },
  unreadable: {
    message:
      "Your authenticator cannot be checked right now. Use a recovery code, or ask for a reset."
  }
};

/** A code from the authenticator app, or a recovery code as it was written down. */
export const mfaCode = z.string().trim().min(1).max(40);

/** Adds the fresh code a risky action carries to its strict request schema. */
export const withCode = (schema) => schema.extend({ mfaCode });

// The account's secret, or null when no configured key opens it any more (a retired key was
// dropped from the list). The log names the account so an operator can reset it.
function readSecret({ _id, mfa }) {
  try {
    return decryptSecret(mfa.secret);
  } catch {
    console.error(
      `The second-factor secret of account ${_id} cannot be read: no configured key opens it.`
    );
    return null;
  }
}

// Spends the code against the account's stored secret and recovery codes: "ok", or why it was
// refused ("wrong", "replay", "unreadable"). Each write is conditional on the state it was checked
// against, so a code used twice at once wins once. A recovery code needs no key.
async function spend(user, code) {
  const { _id, mfa } = user;
  const secret = readSecret(user);
  const step = secret ? matchStep(secret, code) : null;
  if (step !== null) {
    const { modifiedCount } = await User.updateOne(
      { _id, "mfa.lastStep": { $not: { $gte: step } } },
      { $set: { "mfa.lastStep": step } }
    );
    if (modifiedCount !== 1) return "replay";
    // A secret under a retired key is re-encrypted while it can still be read.
    if (!isCurrentKey(mfa.secret))
      await User.updateOne(
        { _id, "mfa.secret": mfa.secret },
        { $set: { "mfa.secret": encryptSecret(secret) } }
      );
    return "ok";
  }
  // A 6-digit code is the authenticator's, never a recovery code, and without the key it is no guess.
  if (!secret && /^\d{6}$/.test(code)) return "unreadable";
  const hash = recoveryHash(code);
  const { modifiedCount } = await User.updateOne(
    { _id, "mfa.enabled": true, "mfa.recovery": hash },
    { $pull: { "mfa.recovery": hash } }
  );
  return modifiedCount === 1 ? "ok" : "wrong";
}

/**
 * Accepts one second-factor code of the account `userId`: the code of a time step after the last
 * accepted one, or an unused recovery code. Five wrong codes in ten minutes stop every further
 * attempt for the account (429), a correct code included; a code that was already used, or one the
 * server cannot check, is answered on its own and does not count. Answers 400 or 429 itself and
 * returns false when the code is refused.
 */
export async function spendCode(res, userId, code) {
  const key = `mfa-code:${userId}`;
  const { allowed, retryAfter } = hit(key, WRONG_CODE_LIMIT, WRONG_CODE_WINDOW);
  if (!allowed) {
    tooManyRequests(res, retryAfter);
    return false;
  }
  const user = await User.findById(userId).select("+mfa").lean();
  const outcome = user?.mfa?.secret ? await spend(user, code) : "wrong";
  if (outcome !== "wrong") unhit(key);
  if (outcome === "ok") return true;
  res.status(400).json(REFUSALS[outcome]);
  return false;
}

/** Route guard for a risky action: the body must carry a fresh code of the signed-in account. */
export async function requireFreshCode(req, res, next) {
  if (await spendCode(res, req.user._id, req.body.mfaCode)) next();
}

async function mailEnrolLink(user) {
  const token = signBoundLink("mfa-enrol", user, "30m");
  const link = `${process.env.FRONTEND_URL}/auth/mfa-enrol#token=${token}`;
  return mailer.sendMail({
    to: user.email,
    ...mfaEnrolLink({ username: user.username, link })
  });
}

/**
 * The answer to a staff member's correct password: no session yet. An account with a second factor
 * gets a pre-auth step that one code turns into a session. An account without one is never enrolled
 * on its password alone: the link that starts enrolment goes to its confirmed address.
 */
export async function secondFactorStep(res, user) {
  if (user.mfa?.enabled) {
    const jti = randomUUID();
    await User.updateOne({ _id: user._id }, { $set: { "mfa.pending": jti } });
    issueMfaStep(res, "mfa-pending", user, jti);
    return res.json({ mfa: "code" });
  }
  if (!user.verified)
    return res.status(403).json({
      error: "Verify your email address before signing in as staff."
    });
  const mailSent =
    hit(`mfa-mail:${user._id}`, ENROL_MAILS_PER_HOUR, HOUR).allowed &&
    (await mailEnrolLink(user));
  return res.json({ mfa: "enrol", mailSent });
}
