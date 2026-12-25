import express from "express";
import { tooManyRequests } from "./http.js";

// An in-memory fixed-window limiter. Counters live in this process only.
// shortcut: per instance, so a second server instance doubles every limit; move the counters to a
// MongoDB TTL collection when the app runs on more than one instance.
const buckets = new Map();

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

// Expired counters are swept at most this often, so one-off keys cannot pile up and a busy server
// does not walk the whole map on every hit.
const SWEEP_EVERY = MINUTE;
let lastSweep = 0;

// Every limit is multiplied by RATE_LIMIT_FACTOR (default 1), read on each hit so a test or a local
// end-to-end run can scale the limits without touching the code.
const factor = () => {
  const value = Number(process.env.RATE_LIMIT_FACTOR);
  return value > 0 ? value : 1;
};
const scaled = (limit) => Math.max(1, Math.round(limit * factor()));

function liveBucket(key, windowMs, now) {
  if (now - lastSweep >= SWEEP_EVERY) {
    for (const [name, bucket] of buckets)
      if (bucket.resetAt <= now) buckets.delete(name);
    lastSweep = now;
  }
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  return bucket;
}

const secondsLeft = (bucket, now) => Math.ceil((bucket.resetAt - now) / 1000);

/**
 * Counts one hit on `key` in a fixed window of `windowMs` and answers whether it is within `limit`
 * (scaled by RATE_LIMIT_FACTOR), plus the whole seconds until the window ends.
 */
export function hit(key, limit, windowMs, now = Date.now()) {
  const bucket = liveBucket(key, windowMs, now);
  bucket.count += 1;
  return {
    allowed: bucket.count <= scaled(limit),
    retryAfter: secondsLeft(bucket, now)
  };
}

/** Takes back one hit, for a request that turned out not to count (a successful login). */
export function unhit(key) {
  const bucket = buckets.get(key);
  if (bucket && bucket.count > 0) bucket.count -= 1;
}

/**
 * Counts one hit on every `[key, limit, windowMs]` rule, or on none: when any rule is already full,
 * nothing is counted and the longest wait is answered. A key repeated in `rules` counts once per
 * repeat.
 */
export function claim(rules, now = Date.now()) {
  const pending = new Map();
  let retryAfter = 0;
  for (const [key, limit, windowMs] of rules) {
    const bucket = liveBucket(key, windowMs, now);
    const extra = (pending.get(key) ?? 0) + 1;
    pending.set(key, extra);
    if (bucket.count + extra > scaled(limit))
      retryAfter = Math.max(retryAfter, secondsLeft(bucket, now));
  }
  if (retryAfter > 0) return { allowed: false, retryAfter };
  for (const [key, limit, windowMs] of rules) hit(key, limit, windowMs, now);
  return { allowed: true, retryAfter: 0 };
}

/** Forgets every counter. Tests call it between cases. */
export function resetLimits() {
  buckets.clear();
  lastSweep = 0;
}

/** How many counters are held. Tests read it to see a sweep. */
export const trackedKeys = () => buckets.size;

const hextet = (group) => group.replace(/^0+(?=.)/, "");

/**
 * The key a client address is counted under: an IPv4-mapped IPv6 address counts as its IPv4
 * address, and an IPv6 address counts as its /64 (the first four hextets), the smallest block a
 * single subscriber is handed, so rotating inside it does not reset a limit.
 */
export function clientKey(ip = "") {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.toLowerCase().replace(/%.*$/, "").split("::");
  const groups = (part) => (part ? part.split(":") : []);
  const start = groups(head);
  const end = tail === undefined ? [] : groups(tail);
  const fill =
    tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length);
  const first = [...start, ...Array(fill).fill("0"), ...end].slice(0, 4);
  return `${first.map(hextet).join(":")}::/64`;
}

/**
 * Express middleware that answers 429 with a `Retry-After` header once `key(req)` has made more than
 * `limit` requests in `windowMs`. A request whose key is null is not counted. With `refundIf`, a
 * request whose finished response passes it is taken back out of the count.
 */
export function limiter({ name, limit, windowMs, key, refundIf }) {
  return function rateLimit(req, res, next) {
    const id = key(req);
    if (id == null) return next();
    const bucketKey = `${name}:${id}`;
    const { allowed, retryAfter } = hit(bucketKey, limit, windowMs);
    if (!allowed) return tooManyRequests(res, retryAfter);
    if (refundIf) res.once("finish", () => refundIf(res) && unhit(bucketKey));
    return next();
  };
}

const byIp = (req) => clientKey(req.ip);
// A body field that is not a string has no identity to count.
const byField = (field) => (req) => {
  const value = req.body?.[field];
  return typeof value === "string" ? value.trim().toLowerCase() : null;
};
/** Whether a request under `/api` is the payment provider's webhook, with or without a trailing slash. */
export const isWebhook = (req) => /^\/shop\/webhook\/?$/.test(req.path);

// Matched like the router matches: any case, with or without a trailing slash.
const UPLOAD = /^\/api\/pictures\/(profile|question)\/?$/i;
/** Whether a request is a picture upload, wherever the middleware asking is mounted. */
export const isPictureUpload = (req) =>
  req.method === "POST" && UPLOAD.test(req.baseUrl + req.path);
// A stored picture, which has a limit of its own: one page can show hundreds. Case matters, as it
// does for the public route, so no other spelling goes uncounted.
const isPictureRead = (req) =>
  req.method === "GET" && /^\/pictures\/[^/]+\/?$/.test(req.path);

export const limits = {
  // Every /api request but a picture read, per client address. The payment provider's webhook is
  // never counted: a 429 would make it retry later, and a payment could be settled late.
  anyRequest: limiter({
    name: "ip",
    limit: 600,
    windowMs: MINUTE,
    key: (req) =>
      isWebhook(req) || isPictureRead(req) ? null : clientKey(req.ip)
  }),
  // Pictures never change and browsers keep them, so this only has to stop a flood: a leaderboard
  // asks for about 400 at once.
  pictureByIp: limiter({
    name: "picture-ip",
    limit: 3000,
    windowMs: MINUTE,
    key: (req) => clientKey(req.ip)
  }),
  loginByIp: limiter({
    name: "login-ip",
    limit: 20,
    windowMs: 15 * MINUTE,
    key: byIp
  }),
  // Only a failed login stays on the account's count: a player who signs in does not run it down.
  loginByUsername: limiter({
    name: "login-user",
    limit: 10,
    windowMs: 15 * MINUTE,
    key: byField("username"),
    refundIf: (res) => res.statusCode < 400
  }),
  // The second-factor steps, together: they guess codes and exchange mailed links, and a password
  // holder with many staff accounts would otherwise get the per-account allowance on each of them.
  mfaByIp: limiter({
    name: "mfa-ip",
    limit: 20,
    windowMs: 15 * MINUTE,
    key: byIp
  }),
  // Routes that send a mail to an address the caller names or that costs the shared mail quota.
  mailByIp: limiter({ name: "mail-ip", limit: 10, windowMs: HOUR, key: byIp }),
  mailByEmail: limiter({
    name: "mail-email",
    limit: 3,
    windowMs: HOUR,
    key: byField("email")
  }),
  // Signed-in players, counted per account (mounted after the session check).
  mailByAccount: limiter({
    name: "mail-account",
    limit: 3,
    windowMs: HOUR,
    key: (req) => req.user?.username
  }),
  // Each upload is decoded and stored. 20 fills the review queue a player may have
  // (MAX_PENDING_PER_PLAYER).
  uploadByUser: limiter({
    name: "upload-user",
    limit: 20,
    windowMs: HOUR,
    key: (req) => req.user.username
  }),
  guestSessionByIp: limiter({
    name: "guest-session",
    limit: 5,
    windowMs: HOUR,
    key: byIp
  }),
  // Guest lobbies per client address; an account's are not counted, and neither is a refused create.
  guestLobbyByIp: limiter({
    name: "guest-lobby",
    limit: 20,
    windowMs: HOUR,
    key: (req) => (req.user.guest ? clientKey(req.ip) : null),
    refundIf: (res) => res.statusCode >= 400
  }),
  // A code is short enough to guess, so each account gets few tries.
  roomCodeByAccount: limiter({
    name: "room-code",
    limit: 20,
    windowMs: 15 * MINUTE,
    key: (req) => req.user.username
  }),
  reportByUser: limiter({
    name: "report-user",
    limit: 10,
    windowMs: HOUR,
    key: (req) => req.user?.username
  }),
  questionReportByUser: limiter({
    name: "question-report-user",
    limit: 10,
    windowMs: HOUR,
    key: (req) => req.user.username
  })
};

// Limits on the anonymous routes that guess passwords or send mail, mounted under /api once the body
// is parsed and before the route runs.
export const endpointLimits = express.Router();
endpointLimits.post("/auth/login", limits.loginByIp, limits.loginByUsername);
endpointLimits.post(
  "/auth/forgotpassword",
  limits.mailByIp,
  limits.mailByEmail
);
for (const path of [
  "/auth/register",
  "/auth/send-verification-email",
  "/settings/contact"
])
  endpointLimits.post(path, limits.mailByIp);
endpointLimits.post("/auth/guest", limits.guestSessionByIp);
for (const path of [
  "/mfa/verify",
  "/mfa/enrol/link",
  "/mfa/enrol",
  "/mfa/enrol/confirm"
])
  endpointLimits.post(path, limits.mfaByIp);

// Limits on signed-in routes, mounted under /api after the session check.
export const accountLimits = express.Router();
accountLimits.post("/profile/report", limits.reportByUser);
accountLimits.use((req, res, next) =>
  isPictureUpload(req) ? limits.uploadByUser(req, res, next) : next()
);
for (const path of ["/lobby/create", "/knowledgelobby/create"])
  accountLimits.post(path, limits.guestLobbyByIp);
accountLimits.get("/lobby/code/:code", limits.roomCodeByAccount);
accountLimits.post("/question-reports", limits.questionReportByUser);
for (const path of [
  "/settings/change-email",
  "/settings/change-password",
  "/settings/delete-account"
])
  accountLimits.post(path, limits.mailByIp, limits.mailByAccount);
