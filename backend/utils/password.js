import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import User from "../models/User.js";
import { LINK_USED, userOfPasswordLink } from "./links.js";
import { hashPassword } from "./passwordHash.js";
import { closeUserSockets } from "./revoke.js";

const KEPT_PASSWORDS = 3;

const RANGE_URL = "https://api.pwnedpasswords.com/range/";
const BREACH_TIMEOUT_MS = 2000;
// One row of a range answer: the 35 hash characters after the prefix, and how often it was seen.
const RANGE_ROW = /^([0-9A-F]{35}):(\d+)$/;

const BREACHED_MESSAGE =
  "This password appears in known data breaches. Choose a different one.";

/**
 * Whether the password is in the Have I Been Pwned breach list. Only the first 5 characters of its
 * SHA-1 hash leave the server. The check fails open: when the service cannot answer in time the
 * password is accepted, and one line says so without the password or its hash.
 * The range service is keyed on SHA-1, so no other hash can query it; stored passwords use bcrypt.
 */
export async function isBreached(plain) {
  const hash = createHash("sha1").update(plain).digest("hex").toUpperCase();
  const suffix = hash.slice(5);
  try {
    const res = await fetch(`${RANGE_URL}${hash.slice(0, 5)}`, {
      headers: { "Add-Padding": "true" },
      signal: AbortSignal.timeout(BREACH_TIMEOUT_MS)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = (await res.text())
      .split(/\r?\n/)
      .map((line) => RANGE_ROW.exec(line))
      .filter(Boolean);
    // A padded answer always holds rows; a page from a proxy or captive portal does not.
    if (!rows.length) throw new Error("answer is not a range list");
    // Padding rows carry a count of 0 and are not breaches.
    return rows.some(
      ([, rowSuffix, count]) => rowSuffix === suffix && Number(count) > 0
    );
  } catch (err) {
    console.warn(
      `Breached-password check skipped: ${err.cause?.code ?? err.message}`
    );
    return false;
  }
}

/** The `{ status, body }` to send for a breached password, or null. */
export async function breachFailure(plain) {
  if (!(await isBreached(plain))) return null;
  return {
    status: 400,
    body: {
      message: BREACHED_MESSAGE,
      errors: [{ msg: BREACHED_MESSAGE }]
    }
  };
}

async function reuseFailure(user, plain) {
  for (const previous of user.previousPasswords ?? []) {
    if (await bcrypt.compare(plain, previous))
      return {
        status: 400,
        body: {
          errors: [
            {
              msg: `Your new password cannot be the same as your last ${KEPT_PASSWORDS} passwords.`
            }
          ]
        }
      };
  }
  return null;
}

/**
 * Sets the password of a stored user: refuses a breached or recently used one, hashes it, keeps the
 * last few hashes and shifts the token version so every session ends. The write only applies to the
 * exact hash and email `user` was loaded with, so of two parallel calls one wins. Returns
 * `{ status, body }` for the failure to send, or null once the password is changed and every
 * socket of the user closed. The caller has checked the rules of `validatePassword`. A `session`
 * puts the write in that transaction, and then the caller closes the sockets once it has committed.
 */
async function setPassword(user, plain, session) {
  const failure =
    (await breachFailure(plain)) ?? (await reuseFailure(user, plain));
  if (failure) return failure;

  const hashed = await hashPassword(plain);
  const changed = await User.findOneAndUpdate(
    { _id: user._id, email: user.email, password: user.password },
    {
      $set: { password: hashed },
      $push: {
        previousPasswords: { $each: [hashed], $slice: -KEPT_PASSWORDS }
      },
      $inc: { tokenVersion: 1 }
    },
    { session }
  );
  if (!changed) return LINK_USED;
  if (!session) closeUserSockets(user.username);
  return null;
}

/** Sets the password of the user a reset or change-password link is bound to; see `setPassword`. */
export async function replacePassword(claims, plain, session) {
  const user = await userOfPasswordLink(claims);
  return user ? setPassword(user, plain, session) : LINK_USED;
}
