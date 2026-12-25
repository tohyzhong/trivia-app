import express from "express";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import cors from "cors";
import helmet from "helmet";

import authRoutes from "./routes/auth/router.js";
import "./routes/auth/session.js";
import "./routes/auth/recovery.js";
import "./routes/auth/verification.js";
import mfaRoutes from "./routes/mfa.js";
import profileRoutes from "./routes/profile.js";
import "./routes/moderation.js";
import settingsRoutes from "./routes/settings.js";
import friendRoutes from "./routes/friend.js";
import lobbyRoutes, {
  knowledgeRouter as knowledgeLobbyRoutes
} from "./routes/lobby/router.js";
import "./routes/lobby/lifecycle.js";
import "./routes/lobby/room.js";
import "./routes/lobby/play.js";
import "./routes/lobby/code.js";
import "./routes/lobby/twentyq.js";
import questionRoutes from "./routes/question.js";
import questionReportRoutes from "./routes/questionReport.js";
import corpusRoutes from "./routes/corpus.js";
import leaderboardRoutes from "./routes/leaderboard.js";
import shopRoutes from "./routes/shop.js";
import promptRoutes from "./routes/prompts.js";
import pictureRoutes from "./routes/pictures.js";
import dailyRoutes from "./routes/daily.js";
import trendRoutes from "./routes/trends.js";
import twentyqMemeRoutes from "./routes/twentyqMemes.js";
import authenticate, { authenticateOrGuest } from "./routes/authMiddleware.js";
import JevUsage from "./models/JevUsage.js";
import Profile from "./models/Profile.js";
import User from "./models/User.js";
import {
  defaultBody,
  errorHandler,
  mailRefusalScope,
  requestId,
  requestLogLine,
  trustProxyHops
} from "./utils/http.js";
import { accountLimits, endpointLimits, limits } from "./utils/limits.js";
import { requireCurrentClient } from "./utils/clientVersion.js";
import { csrfTokenRoute, requireCsrf } from "./utils/csrf.js";
import { ALLOWED_ORIGINS, requireAllowedOrigin } from "./utils/origin.js";
import { securityEvents } from "./utils/logger.js";

import morgan from "morgan";

const app = express();
// The reverse proxies in front of the server each append the address they saw; the client address is
// the one the last trusted proxy appended.
app.set("trust proxy", trustProxyHops());
app.disable("x-powered-by");
// Private JSON is never revalidated or shared, so no ETag is sent either.
app.disable("etag");
app.use(requestId);
// The API serves JSON only, so its replies may load nothing and may not be framed. The SPA's own policy is its meta tag.
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] }
    },
    crossOriginResourcePolicy: { policy: "same-site" },
    referrerPolicy: { policy: "no-referrer" }
  })
);
app.use("/api", function noStore(req, res, next) {
  res.set("Cache-Control", "no-store");
  next();
});
// CORS comes first so that a 429 or a 413 reaches the page too, and an allowed origin's preflight is
// answered before it can be counted. A refused origin's preflight falls through and counts like any
// other request.
app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin) return callback(null, true);
      // A refusal is no error: the answer carries no CORS headers, so the browser withholds it.
      callback(null, ALLOWED_ORIGINS.has(origin));
    },
    credentials: true,
    exposedHeaders: ["Retry-After", "X-Request-Id"],
    // Browsers cache an answered preflight this long (seconds); most cap it at 600 or 7200.
    maxAge: 600
  })
);
// Before every check that can refuse a request, so its refusal is logged too.
app.use("/api", securityEvents);
// Right after CORS, before any parser or counter, so a foreign write costs the server nothing.
app.use("/api", requireAllowedOrigin);
// Stripe signs the raw body, so the webhook is read as bytes before express.json() runs.
app.use("/api/shop/webhook", express.raw({ type: "application/json" }));
app.use("/api", limits.anyRequest);
// Express matches its routes case-insensitively on the decoded path, so the prompt routes are
// skipped the same way: a raw prefix check would read a body the staff guard must refuse first.
const PROMPTS_PREFIX = /^\/api\/prompts(\/|$)/i;

// A prompt is larger than any other body, so the prompt routes read their own, after their guard.
app.use(
  express.json({
    limit: "20kb",
    type: (req) => {
      let path = req.path;
      try {
        path = decodeURIComponent(path);
      } catch {
        // A path that cannot be decoded matches no route; parsing it decides nothing.
      }
      return req.is("application/json") && !PROMPTS_PREFIX.test(path);
    }
  })
);
app.use(defaultBody);
app.use(cookieParser());
// CSRF tokens are checked before any router reads a cookie; safe calls issue one.
app.use("/api", requireCsrf);
app.get("/api/csrf-token", csrfTokenRoute);
app.use(mailRefusalScope);

let isConnected = false;

// The indexes a rule relies on (names unique whatever their case, one usage row to count on) are
// built at startup; a build that fails (for example on an existing duplicate) is logged by name,
// without the offending value, and the server keeps running.
export const buildIdentityIndexes = async () => {
  try {
    await Promise.all([User.init(), Profile.init(), JevUsage.init()]);
  } catch (err) {
    console.error(`Index build failed: ${err.codeName ?? err.name}`);
  }
};

export const connectMongo = async () => {
  if (isConnected) {
    console.log("MongoDB already connected");
    return;
  }

  try {
    await mongoose.connect(
      process.env.CONNECTION_STRING + process.env.NODE_ENV
    );
    isConnected = true;
    console.info("MongoDB connected");
    await buildIdentityIndexes();
  } catch (err) {
    throw new Error("MongoDB connection error", { cause: err });
  }
};

app.use(morgan(requestLogLine));

// Every router, by mount path. Anything mounted here is protected unless listed in PUBLIC_ENDPOINTS.
export const apiRouters = {
  // User Authentication for Login Page
  "/auth": authRoutes,
  // Staff second factor: the sign-in code step and enrolment
  "/mfa": mfaRoutes,
  // User Profile for Profile Page
  "/profile": profileRoutes,
  // Settings Page (Change Email, Change Password, Delete Account)
  "/settings": settingsRoutes,
  // Friends
  "/friends": friendRoutes,
  // Lobby (Classic)
  "/lobby": lobbyRoutes,
  // Lobby (Knowledge)
  "/knowledgelobby": knowledgeLobbyRoutes,
  // Question Requests
  "/questions": questionRoutes,
  "/question-reports": questionReportRoutes,
  // What play says about the question bank, for admins
  "/admin/corpus": corpusRoutes,
  // The staff prompt editor and its suggestion queue
  "/prompts": promptRoutes,
  // Leaderboard
  "/leaderboard": leaderboardRoutes,
  // Shop
  "/shop": shopRoutes,
  // Uploaded profile and question pictures
  "/pictures": pictureRoutes,
  // The daily picture puzzle
  "/daily": dailyRoutes,
  // Trending meme names for the staff to write questions from
  "/admin/trends": trendRoutes,
  // The memes of Meme 20 Questions, for staff
  "/twentyq-memes": twentyqMemeRoutes
};

// The only anonymous endpoints, as "METHOD path under /api". A new route is not on this list, so it needs a session.
const PUBLIC_ENDPOINTS = new Set([
  // Answers a visitor without a session cookie as a guest; routes/auth/session.js checks a cookie itself.
  "GET /auth/me",
  "POST /auth/guest",
  "POST /auth/register",
  "POST /auth/login",
  "POST /auth/logout",
  "POST /auth/forgotpassword",
  "POST /auth/verifyreset",
  "POST /auth/resetpassword",
  "POST /auth/send-verification-email",
  "POST /auth/verify",
  // Authorised by their own step token (a cookie that is never a session), checked in routes/mfa.js.
  "POST /mfa/verify",
  "POST /mfa/enrol/link",
  "POST /mfa/enrol",
  "POST /mfa/enrol/confirm",
  "POST /settings/contact",
  "POST /settings/verify-action",
  "POST /shop/webhook"
]);
// Stored pictures are anonymous too; their path carries the hash, so it is matched by shape.
const PUBLIC_PICTURE = /^GET \/pictures\/[^/]+$/;
const isPublic = (route) =>
  PUBLIC_ENDPOINTS.has(route) || PUBLIC_PICTURE.test(route);

app.use("/api", endpointLimits);
// Before the session check, so a build from before the round protocol changed is told to reload
// instead of being signed out by a 401.
app.use("/api/lobby", requireCurrentClient);

// Routers that accept other token types (guest sessions, MFA pre-auth) mount here, before the guard.
// The only routes a guest session reaches, the calls of a solo game and of the daily puzzle; every
// other route refuses it.
const guestRouter = express.Router();
for (const path of [
  "/lobby/create",
  "/lobby/connect/:lobbyId",
  "/lobby/updateSettings/:lobbyId",
  "/lobby/startlobby/:lobbyId",
  "/lobby/submit/:lobbyId",
  "/lobby/lock/:lobbyId",
  "/lobby/ready/:lobbyId",
  "/lobby/intermission-ready/:lobbyId",
  "/lobby/leave/:lobbyId",
  "/knowledgelobby/create",
  "/knowledgelobby/updateSettings/:lobbyId",
  "/daily/:date/guess"
])
  guestRouter.post(path, authenticateOrGuest);
for (const path of [
  "/lobby/check",
  "/knowledgelobby/search",
  // "today" and "archive" read as a date here; the daily router refuses a guest the archive.
  "/daily/:date",
  "/daily/:date/stage/:n"
])
  guestRouter.get(path, authenticateOrGuest);
app.use("/api", guestRouter);

const publicRouter = express.Router();
publicRouter.use((req, res, next) =>
  // Express routes "/x/" like "/x", so the match ignores one trailing slash.
  isPublic(`${req.method} ${req.path.replace(/\/$/, "")}`)
    ? next()
    : next("router")
);
for (const [path, router] of Object.entries(apiRouters))
  publicRouter.use(path, router);
app.use("/api", publicRouter);

app.use("/api", authenticate);
app.use("/api", accountLimits);
for (const [path, router] of Object.entries(apiRouters))
  app.use(`/api${path}`, router);

app.use(errorHandler);

export default app;
