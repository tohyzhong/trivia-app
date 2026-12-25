import { randomBytes, timingSafeEqual } from "node:crypto";
import { isWebhook } from "./limits.js";
import { COOKIE_OPTS } from "./session.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const isToken = (value) => typeof value === "string" && value.length > 0;

/**
 * Double-submit CSRF check, mounted after cookieParser and before the routers.
 * Safe requests get a token issued when they have none; unsafe requests must echo
 * the cookie value in the header. The Stripe webhook is signed, not cookie-authenticated.
 * `requireAllowedOrigin` still runs first, as defence in depth.
 */
export function requireCsrf(req, res, next) {
  if (SAFE_METHODS.has(req.method)) {
    if (!req.cookies?.csrfToken) {
      const token = randomBytes(32).toString("base64url");
      res.cookie("csrfToken", token, {
        ...COOKIE_OPTS,
        httpOnly: false,
        maxAge: 24 * 60 * 60 * 1000
      });
      res.locals.csrfToken = token;
    }
    return next();
  }
  if (isWebhook(req)) return next();
  const cookieToken = req.cookies.csrfToken;
  const headerToken = req.get("x-csrf-token");
  if (
    !isToken(cookieToken) ||
    !isToken(headerToken) ||
    Buffer.byteLength(headerToken) !== Buffer.byteLength(cookieToken) ||
    !timingSafeEqual(Buffer.from(headerToken), Buffer.from(cookieToken))
  )
    return res
      .status(403)
      .json({ message: "This request is missing a valid CSRF token." });
  return next();
}

/** GET /api/csrf-token: hands the SPA the token its next write echoes. */
export function csrfTokenRoute(req, res) {
  let token = req.cookies?.csrfToken ?? res.locals.csrfToken;
  if (!isToken(token)) {
    token = randomBytes(32).toString("base64url");
    res.cookie("csrfToken", token, {
      ...COOKIE_OPTS,
      httpOnly: false,
      maxAge: 24 * 60 * 60 * 1000
    });
  }
  return res.json({ csrfToken: token });
}
