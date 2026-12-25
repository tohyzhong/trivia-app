import jwt from "jsonwebtoken";
import { signingKeys } from "../config.js";
import User from "../models/User.js";
import { isStaff } from "./roles.js";
import { decryptCookieValue, encryptCookieValue } from "./cookieCrypto.js";

export { decryptCookieValue, encryptCookieValue } from "./cookieCrypto.js";

export const ISSUER = "rizzquiz";
const AUDIENCE = "rizzquiz-session";
const HOUR = 60 * 60;

/** A session token lives 24 h and is renewed when under 12 h remain. */
const SESSION_TTL = 24 * HOUR;
const RENEW_BELOW = 12 * HOUR;
/** Longest a session lasts from its login, however often it is renewed (see docs/reference/security-model.md). */
const MAX_SESSION_AGE = 7 * 24 * HOUR;

const isProduction = () => process.env.NODE_ENV === "production";

// Environment is read per use: dotenv runs after this module is imported (scripts and tests enter
// without `bootCheck.js`).
export const COOKIE_OPTS = {
  httpOnly: true,
  path: "/",
  get secure() {
    return isProduction();
  },
  get sameSite() {
    return isProduction() ? "none" : "lax";
  }
};

/** `__Host-` pins the cookie to this host over HTTPS (Secure, Path=/, no Domain). */
export const sessionCookieName = () =>
  isProduction() ? "__Host-token" : "token";

// Newest key first; older keys stay valid so a rotation does not sign everyone out.
export const signingSecrets = () => signingKeys(process.env);

/** The key new tokens are signed with: the newest of the list. */
export const signingSecret = () => signingSecrets()[0];

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** The authentication methods a session token that went through the second factor records (RFC 8176). */
const MFA_METHODS = ["pwd", "mfa"];

/** Every token this app signs as a cookie; `claims` may set the `iat` its lifetime runs from. */
const signToken = (claims, audience, expiresIn) =>
  jwt.sign(claims, signingSecret(), {
    algorithm: "HS256",
    expiresIn,
    issuer: ISSUER,
    audience
  });

/**
 * The signed session token for a user; `authAt` is when the user last logged in. `mfa` marks a
 * session that completed the second factor, which every staff session must have.
 */
export function signSession(user, authAt = nowSeconds(), mfa = false) {
  return signToken(
    {
      typ: "session",
      sub: String(user._id),
      tv: user.tokenVersion ?? 0,
      authAt,
      ...(mfa && { amr: MFA_METHODS })
    },
    AUDIENCE,
    SESSION_TTL
  );
}

/** Sets the session cookie. A renewal passes the `authAt` and `mfa` of the session it replaces. */
export function issueSession(res, user, authAt, mfa) {
  res.cookie(
    sessionCookieName(),
    encryptCookieValue(signSession(user, authAt, mfa)),
    {
      ...COOKIE_OPTS,
      maxAge: SESSION_TTL * 1000
    }
  );
}

export function clearSession(res) {
  res.clearCookie(sessionCookieName(), COOKIE_OPTS);
}

/** What a sign-in answers with: the account's state, never a token. */
export const accountSummary = (user) => ({
  email: user.email,
  verified: user.verified,
  role: user.role || "user",
  chatBan: user.chatBan,
  gameBan: user.gameBan
});

/** How long a guest session lasts from its start; it is never renewed. */
const GUEST_TTL = 2 * HOUR;

/** Sets the cookie of a visitor with no account and returns when it ends. */
export function issueGuestSession(res, username) {
  const iat = nowSeconds();
  const token = signToken(
    { typ: "guest", sub: username, iat },
    AUDIENCE,
    GUEST_TTL
  );
  res.cookie(sessionCookieName(), encryptCookieValue(token), {
    ...COOKIE_OPTS,
    maxAge: GUEST_TTL * 1000
  });
  return new Date((iat + GUEST_TTL) * 1000);
}

function verifyToken(token, audience = AUDIENCE) {
  let failure;
  for (const secret of signingSecrets()) {
    try {
      return jwt.verify(token, secret, {
        algorithms: ["HS256"],
        issuer: ISSUER,
        audience
      });
    } catch (err) {
      failure = err;
    }
  }
  throw failure;
}

/** Verifies a sealed cookie value: decrypt first, then check the signature. */
const verifyCookieValue = (sealed, audience) => {
  const plain = decryptCookieValue(sealed);
  if (!plain) throw new Error("Sealed cookie value is unreadable");
  return verifyToken(plain, audience);
};

const MFA_AUDIENCE = "rizzquiz-mfa";
/** How long the second-factor step lasts: a sign-in waiting for its code, or an enrolment. */
const MFA_TTL = { "mfa-pending": 5 * 60, "mfa-enrol": 30 * 60 };

/** The cookie that carries a second-factor step token. It is never a session and reaches only `/api/mfa`. */
export const mfaCookieName = () => (isProduction() ? "__Host-mfa" : "mfa");

/** Sets the step token: `typ` is `mfa-pending` (with the `jti` the account is waiting on) or `mfa-enrol`. */
export function issueMfaStep(res, typ, user, jti) {
  const token = signToken(
    {
      typ,
      sub: String(user._id),
      tv: user.tokenVersion ?? 0,
      ...(jti && { jti })
    },
    MFA_AUDIENCE,
    MFA_TTL[typ]
  );
  res.cookie(mfaCookieName(), encryptCookieValue(token), {
    ...COOKIE_OPTS,
    maxAge: MFA_TTL[typ] * 1000
  });
}

export function clearMfaStep(res) {
  res.clearCookie(mfaCookieName(), COOKIE_OPTS);
}

/** The claims of the request's step token when it is a live one of type `typ`, else null. */
export function readMfaStep(req, typ) {
  const token = req.cookies?.[mfaCookieName()];
  if (!token) return null;
  try {
    const claims = verifyCookieValue(token, MFA_AUDIENCE);
    return claims.typ === typ && isAccountId(claims.sub) ? claims : null;
  } catch {
    return null;
  }
}

// The shapes of `sub` the server signs. The claim reaches database lookups and field paths, so a
// token with any other is no session, although its signature holds.
const ACCOUNT_ID = /^[0-9a-f]{24}$/;
const GUEST_NAME = /^Guest-[A-Z2-7]{8}$/;
const isShaped = (sub, shape) => typeof sub === "string" && shape.test(sub);
/** Whether a token's `sub` has the shape of an account id, as the server signs it. */
export const isAccountId = (sub) => isShaped(sub, ACCOUNT_ID);

/** The guest a session cookie value stands for, or null when it is not a live guest session. */
export function resolveGuest(token) {
  if (!token) return null;
  try {
    const { typ, sub } = verifyCookieValue(token);
    return typ === "guest" && isShaped(sub, GUEST_NAME)
      ? { username: sub, guest: true }
      : null;
  } catch {
    return null;
  }
}

/**
 * The user a session cookie value stands for, with the claims it carried, or null when the cookie
 * is not a live session: not signed by us, not a session token, too old, or its account is gone or
 * has signed out everywhere (token version).
 */
export async function resolveSession(token) {
  if (!token) return null;
  let claims;
  try {
    claims = verifyCookieValue(token);
  } catch {
    return null;
  }
  if (claims.typ !== "session" || typeof claims.authAt !== "number")
    return null;
  if (!isAccountId(claims.sub)) return null;
  if (nowSeconds() - claims.authAt > MAX_SESSION_AGE) return null;

  // lean() skips schema defaults: accounts stored before a field existed read as version 0 and role "user".
  const user = await User.findById(
    claims.sub,
    "username email role verified chatBan gameBan tokenVersion"
  ).lean();
  if (!standsBehind(user, claims)) return null;
  return { user: { ...user, role: user.role ?? "user" }, claims };
}

const hasSecondFactor = (claims) =>
  Array.isArray(claims.amr) && claims.amr.includes("mfa");

// Whether the stored account still backs the claims: it exists, has not signed out everywhere, and,
// for staff, the session went through the second factor (one from before it existed did not).
const standsBehind = (user, claims) =>
  Boolean(user) &&
  (user.tokenVersion ?? 0) === claims.tv &&
  (!isStaff(user.role) || hasSecondFactor(claims));

/** Re-issues the cookie once less than 12 h remain; `authAt` and the second factor carry over. */
export function renewSession(res, { user, claims }) {
  if (claims.exp - nowSeconds() < RENEW_BELOW)
    issueSession(res, user, claims.authAt, hasSecondFactor(claims));
}
