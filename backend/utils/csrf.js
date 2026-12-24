import { randomBytes, timingSafeEqual } from "node:crypto";
import { isWebhook } from "./limits.js";
import { COOKIE_OPTS } from "./session.js";

export const CSRF_COOKIE = "csrfToken";
export const CSRF_HEADER = "x-csrf-token";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Issues a fresh per-client token in a readable cookie (the SPA echoes it back). */
export function issueCsrfToken(res) {
  const token = randomBytes(32).toString("base64url");
  res.cookie(CSRF_COOKIE, token, {
    ...COOKIE_OPTS,
    httpOnly: false,
    maxAge: 24 * 60 * 60 * 1000
  });
  return token;
}

const equal = (a, b) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * Double-submit CSRF check, mounted after cookieParser and before the routers.
 * Safe requests get a token issued when they have none; unsafe requests must echo
 * the cookie value in the header. The Stripe webhook is signed, not cookie-authenticated.
 * `requireAllowedOrigin` still runs first, as defence in depth.
 */
export function requireCsrf(req, res, next) {
  if (SAFE_METHODS.has(req.method) || isWebhook(req)) {
    if (SAFE_METHODS.has(req.method) && !req.cookies?.[CSRF_COOKIE])
      issueCsrfToken(res);
    return next();
  }
  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.get(CSRF_HEADER);
  if (!cookieToken || !headerToken || !equal(headerToken, cookieToken))
    return res
      .status(403)
      .json({ message: "This request is missing a valid CSRF token." });
  return next();
}

/** GET /api/csrf-token: hands the SPA the token its next write echoes. */
export function csrfTokenRoute(req, res) {
  res.json({ csrfToken: req.cookies?.[CSRF_COOKIE] ?? issueCsrfToken(res) });
}
