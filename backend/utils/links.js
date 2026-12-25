import { hkdfSync } from "node:crypto";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { ISSUER, signingSecret, isAccountId } from "./session.js";

const PURPOSES = [
  "reset",
  "verify",
  "change-email",
  "change-password",
  "delete-account",
  "mfa-enrol"
];
/** Characters of the stored password hash a password link carries; a changed password changes them. */
const HASH_TAIL = 12;

export const LINK_USED = {
  status: 400,
  body: { error: "This token has already been used." }
};

// Derived from the session signing key when LINK_SECRET is unset, so a key rotation drops the links
// still in flight. Environment is read per use: dotenv runs after this module is imported (scripts
// and tests enter without `bootCheck.js`).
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
  if (!PURPOSES.includes(purpose))
    throw new Error(`Unknown purpose ${purpose}`);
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
  if (!isAccountId(claims.sub)) throw new Error("Link has no subject");
  return claims;
}

/**
 * A signed link bound to the user's password and address (reset, change-password, change-email,
 * mfa-enrol): it stops working once either changes, which `userOfPasswordLink` checks. `extra` adds
 * claims the link acts on.
 */
export const signBoundLink = (purpose, user, ttl, extra) =>
  signLink(
    purpose,
    {
      sub: String(user._id),
      ph: passwordTail(user),
      email: user.email,
      ...extra
    },
    ttl
  );

/**
 * The user a password-bound link was issued for, or null once their password or email changed.
 * `select` adds fields a query leaves out by default (`+mfa`).
 */
export async function userOfPasswordLink(claims, select) {
  const user = await User.findById(claims.sub, select);
  return user && passwordTail(user) === claims.ph && user.email === claims.email
    ? user
    : null;
}

/**
 * The audit fields of a link's account: the link acts without a session, so the account is the actor
 * and the target. Read before the action, because a deletion removes the account.
 */
export async function linkActor(claims) {
  const account = await User.findById(claims.sub, "username role").lean();
  return {
    actor: account?.username,
    actorRole: account?.role ?? "user",
    target: account?.username
  };
}

/**
 * Moves the user a change-email link is bound to onto its new address. The write only applies to
 * the email and password hash the link was checked against, so a link outlives neither. The new
 * address ends every session of the account, sockets included: the caller closes them once the
 * transaction of its `session` has committed. Returns `{ status, body }` for the failure to send,
 * or `{ username }` of the account once the address is changed.
 */
export async function replaceEmail(claims, session) {
  const user = await User.findById(claims.sub);
  if (!user || passwordTail(user) !== claims.ph) return LINK_USED;

  const changed = await User.findOneAndUpdate(
    { _id: user._id, email: claims.email, password: user.password },
    { $set: { email: claims.newEmail }, $inc: { tokenVersion: 1 } },
    { session }
  );
  if (!changed) return LINK_USED;
  return { username: user.username };
}
