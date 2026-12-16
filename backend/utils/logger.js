import { clientKey } from "./limits.js";
import { ALLOWED_ORIGINS } from "./origin.js";

// The only fields a security line carries: a secret cannot ride along under a name nobody listed.
const FIELDS = new Set([
  "reqId",
  "actor",
  "target",
  "username",
  "ip",
  "method",
  "path",
  "status",
  "origin",
  "action",
  "error",
  "reason",
  "paymentIntent",
  "coins"
]);
const VALUE_MAX = 200;
const EMAIL = /([^\s@,;]+)@([^\s@,;]+)/g;

/** The text with every email address cut to its first letter and its domain. */
export const maskEmails = (text) =>
  text.replace(EMAIL, (_, local, domain) => `${local[0]}***@${domain}`);

/**
 * Writes one JSON line for a security event: `{ event, at, ...fields }`. Only the listed fields
 * are kept, strings are cut to 200 characters and email addresses are masked, so no password,
 * token, secret or full address reaches the log.
 */
export function logSecurity(event, fields = {}) {
  const line = { event, at: new Date().toISOString() };
  for (const [key, value] of Object.entries(fields)) {
    if (!FIELDS.has(key)) continue;
    if (typeof value === "number") line[key] = value;
    else if (typeof value === "string")
      line[key] = maskEmails(value).slice(0, VALUE_MAX);
  }
  console.info(JSON.stringify(line));
}

const path = (req) => req.originalUrl.split("?")[0].replace(/\/$/, "");
const isRead = (req) => ["GET", "HEAD", "OPTIONS"].includes(req.method);

// The security event a finished request stands for, with the extra fields it adds, or null.
function eventOf(req, res) {
  const { statusCode } = res;
  if (statusCode === 429) return ["rate_limited"];
  // A write refused with an origin the gate does not allow is the cross-site gate's refusal: it runs before any other check.
  if (
    statusCode === 403 &&
    !isRead(req) &&
    !ALLOWED_ORIGINS.has(req.get("Origin"))
  )
    return ["origin_rejected", { origin: req.get("Origin") }];
  return authEvent(req, statusCode);
}

// The router ignores case and a trailing slash, so a route is matched the same way: a call to
// /api/AUTH/Login/ is a login attempt, and a refused one is a failed attempt.
function authEvent(req, statusCode) {
  const route = `${req.method} ${path(req)}`.toLowerCase();
  if (route === "post /api/auth/resetpassword" && statusCode === 200)
    return ["password_reset"];
  if (route !== "post /api/auth/login") return null;
  // The typed username is only named once it belongs to an account: a failure may hold anything.
  if (statusCode < 400)
    return ["login_success", { username: req.body?.username }];
  return statusCode === 401 ? ["login_failure"] : null;
}

/** Express middleware: logs the security events that every route shares, once the response is sent. */
export function securityEvents(req, res, next) {
  res.once("finish", () => {
    const found = eventOf(req, res);
    if (!found) return;
    const [event, extra] = found;
    logSecurity(event, {
      reqId: req.id,
      ip: clientKey(req.ip),
      method: req.method,
      path: path(req),
      status: res.statusCode,
      ...extra
    });
  });
  next();
}
