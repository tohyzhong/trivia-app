import jwt from "jsonwebtoken";
import User from "../models/User.js";

export const ISSUER = "rizzquiz";
const AUDIENCE = "rizzquiz-session";
const HOUR = 60 * 60;

/** A session token lives 24 h and is renewed when under 12 h remain. */
const SESSION_TTL = 24 * HOUR;
const RENEW_BELOW = 12 * HOUR;
/** Longest a session lasts from its login, however often it is renewed (see SECURITY.md). */
export const MAX_SESSION_AGE = 7 * 24 * HOUR;

const isProduction = () => process.env.NODE_ENV === "production";

// Environment is read per use: dotenv runs after this module is imported.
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
const secrets = () => {
  const listed = (process.env.JWT_SECRETS ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean);
  return listed.length > 0 ? listed : [process.env.JWT_SECRET];
};

/** The key new tokens are signed with: the newest of the list. */
export const signingSecret = () => secrets()[0];

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** The signed session token for a user; `authAt` is when the user last logged in. */
export function signSession(user, authAt = nowSeconds()) {
  return jwt.sign(
    {
      typ: "session",
      sub: String(user._id),
      tv: user.tokenVersion ?? 0,
      authAt
    },
    signingSecret(),
    {
      algorithm: "HS256",
      expiresIn: SESSION_TTL,
      issuer: ISSUER,
      audience: AUDIENCE
    }
  );
}

/** Sets the session cookie. A renewal passes the `authAt` of the session it replaces. */
export function issueSession(res, user, authAt) {
  res.cookie(sessionCookieName(), signSession(user, authAt), {
    ...COOKIE_OPTS,
    maxAge: SESSION_TTL * 1000
  });
}

export function clearSession(res) {
  res.clearCookie(sessionCookieName(), COOKIE_OPTS);
}

/** The claims of a token signed with any listed key, or null. */
function verifyToken(token) {
  for (const secret of secrets()) {
    try {
      return jwt.verify(token, secret, {
        algorithms: ["HS256"],
        issuer: ISSUER,
        audience: AUDIENCE
      });
    } catch {
      // Signed with another key, or not a valid token: try the next key.
    }
  }
  return null;
}

/**
 * The user a session cookie value stands for, with the claims it carried, or null when the cookie
 * is not a live session: not signed by us, not a session token, too old, or its account is gone or
 * has signed out everywhere (token version).
 */
export async function resolveSession(token) {
  if (!token) return null;
  const claims = verifyToken(token);
  if (!claims || claims.typ !== "session" || typeof claims.authAt !== "number")
    return null;
  if (nowSeconds() - claims.authAt > MAX_SESSION_AGE) return null;

  // lean() skips schema defaults: accounts stored before a field existed read as version 0 and role "user".
  const user = await User.findById(
    claims.sub,
    "username email role verified chatBan gameBan tokenVersion"
  ).lean();
  if (!user || (user.tokenVersion ?? 0) !== claims.tv) return null;
  return { user: { ...user, role: user.role ?? "user" }, claims };
}

/** Re-issues the cookie once less than 12 h remain; `authAt` carries over so the 7-day cap holds. */
export function renewSession(res, { user, claims }) {
  if (claims.exp - nowSeconds() < RENEW_BELOW)
    issueSession(res, user, claims.authAt);
}
