import { hkdfSync } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { closeUserSockets } from "./revoke.js";
import { ISSUER, signingSecret } from "./session.js";

/** Characters of the stored password hash a password link carries; a changed password changes them. */
const HASH_TAIL = 12;
const KEPT_PASSWORDS = 3;

export const LINK_USED = {
  status: 400,
  body: { error: "This token has already been used." }
};

// Derived from the session signing key when LINK_SECRET is unset, so a key rotation drops the links
// still in flight. Environment is read per use: dotenv runs after this module is imported.
const linkKey = () =>
  process.env.LINK_SECRET ||
  Buffer.from(hkdfSync("sha256", signingSecret(), "", "rizzquiz-link", 32));

/** Part of the password hash that a reset or change-password link is bound to. */
export const passwordTail = (user) => user.password.slice(-HASH_TAIL);

/**
 * A signed link token for one purpose. `claims.sub` is the user id; the rest binds the link to the
 * account state it acts on, so it stops working once that state changes.
 */
export function signLink(purpose, claims, ttl) {
  return jwt.sign(claims, linkKey(), {
    algorithm: "HS256",
    expiresIn: ttl,
    issuer: ISSUER,
    audience: `${ISSUER}-link-${purpose}`
  });
}

/** The claims of a link signed for `purpose`; throws for any other token. */
export function verifyLink(token, purpose) {
  const claims = jwt.verify(token, linkKey(), {
    algorithms: ["HS256"],
    issuer: ISSUER,
    audience: `${ISSUER}-link-${purpose}`
  });
  if (typeof claims.sub !== "string") throw new Error("Link has no subject");
  return claims;
}

/** The user a reset or change-password link was issued for, or null once their password or email changed. */
export async function userOfPasswordLink(claims) {
  const user = await User.findById(claims.sub);
  return user && passwordTail(user) === claims.ph && user.email === claims.email
    ? user
    : null;
}

/**
 * Sets the password of the user a password link is bound to. The write only applies to the exact
 * hash and email the link was checked against, so of two parallel uses one wins. Returns `{ status, body }`
 * for the failure to send, or null once the password is changed and every session signed out.
 */
export async function replacePassword(claims, newPassword) {
  const user = await userOfPasswordLink(claims);
  if (!user) return LINK_USED;

  for (const previous of user.previousPasswords) {
    if (await bcrypt.compare(newPassword, previous))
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

  const hashed = await bcrypt.hash(newPassword, 10);
  const changed = await User.findOneAndUpdate(
    { _id: user._id, email: user.email, password: user.password },
    {
      $set: { password: hashed },
      $push: {
        previousPasswords: { $each: [hashed], $slice: -KEPT_PASSWORDS }
      },
      $inc: { tokenVersion: 1 }
    }
  );
  if (!changed) return LINK_USED;
  closeUserSockets(user.username);
  return null;
}

/**
 * Moves the user a change-email link is bound to onto its new address. The write only applies to
 * the email and password hash the link was checked against, so a link outlives neither. Returns
 * `{ status, body }` for the failure to send, or null once the address is changed.
 */
export async function replaceEmail(claims) {
  const user = await User.findById(claims.sub);
  if (!user || passwordTail(user) !== claims.ph) return LINK_USED;

  const changed = await User.findOneAndUpdate(
    { _id: user._id, email: claims.email, password: user.password },
    { $set: { email: claims.newEmail } }
  );
  return changed ? null : LINK_USED;
}
