import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

/**
 * Whether a write failed on a unique index (a second lobby for one host, a repeated session id).
 * @param {{ code?: number } | undefined} error
 */
export const isDuplicateKey = (error) => error?.code === 11000;

/** Answers 429 with the seconds to wait in `Retry-After`. */
export function tooManyRequests(res, retryAfter) {
  res.set("Retry-After", String(retryAfter));
  return res
    .status(429)
    .json({ message: "Too many requests. Please try again later." });
}

// The `res.locals` of the request being served, so the mailer can say a cap refused its mail.
export const mailRefusals = new AsyncLocalStorage();

/** Runs the rest of the request with its `res.locals` visible to the mailer. Mount after the body parsers. */
export function mailRefusalScope(req, res, next) {
  mailRefusals.run(res.locals, next);
}

/**
 * Answers 500 without the thrown error, which goes to the log instead of the client. `message` is
 * an optional line the page can show. When a mail cap refused a mail during this request, the caller
 * is told to wait (429) instead.
 */
export function serverError(res, err, message) {
  console.error(err);
  if (res.locals.mailRetryAfter)
    return tooManyRequests(res, res.locals.mailRetryAfter);
  return res
    .status(500)
    .json(
      message ? { message, error: "Server error" } : { error: "Server error" }
    );
}

/** Gives each request an id of the server's own making, on `req.id` and the `X-Request-Id` header. */
export function requestId(req, res, next) {
  req.id = randomUUID();
  res.set("X-Request-Id", req.id);
  next();
}

/** The request log line (a morgan format): the request id and the path, never the query string, which can carry a token. */
export function requestLogLine(tokens, req, res) {
  const path = req.originalUrl.split("?")[0];
  return `${req.id} ${req.method} ${path} ${res.statusCode} ${tokens["response-time"](req, res)} ms`;
}

/** A call with no body reaches its route as an empty one, so a handler's destructuring cannot throw. */
export function defaultBody(req, res, next) {
  req.body ??= {};
  next();
}

/** How many reverse proxies sit in front of the server (`TRUST_PROXY_HOPS`, default 1). */
export function trustProxyHops(env = process.env) {
  const value = env.TRUST_PROXY_HOPS ?? "1";
  if (!/^\d+$/.test(value))
    throw new Error("TRUST_PROXY_HOPS must be a whole number of proxies.");
  return Number(value);
}

const CLIENT_ERRORS = { 413: "Request body too large." };

/**
 * The last error handler: answers `{ message, requestId }` and never the error itself, which goes to
 * the log. A client error with a status (a body that is too large or not JSON) keeps its status.
 */
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(req.id, err);
  const message =
    status === 500
      ? "Server error"
      : (CLIENT_ERRORS[status] ?? "Invalid request.");
  return res.status(status).json({ message, requestId: req.id });
}
