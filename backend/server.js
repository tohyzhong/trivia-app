import express from "express";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import dotenv from "dotenv";
import cors from "cors";

import authRoutes from "./routes/auth.js";
import profileRoutes from "./routes/profile.js";
import settingsRoutes from "./routes/settings.js";
import friendRoutes from "./routes/friend.js";
import lobbyRoutes from "./routes/lobby.js";
import knowledgeLobbyRoutes from "./routes/knowledgelobby.js";
import questionRoutes from "./routes/question.js";
import leaderboardRoutes from "./routes/leaderboard.js";
import shopRoutes from "./routes/shop.js";
import authenticate from "./routes/authMiddleware.js";

import morgan from "morgan";
dotenv.config();
const allowedOrigins = [
  process.env.FRONTEND_URL,
  "http://localhost:5173",
  "https://console.cron-job.org"
];

const app = express();
// Stripe signs the raw body, so the webhook is read as bytes before express.json() runs.
app.use("/api/shop/webhook", express.raw({ type: "application/json" }));
app.use(express.json());
app.use(cookieParser());
app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true
  })
);

let isConnected = false;

export const connectMongo = async () => {
  if (isConnected) {
    console.log("MongoDB already connected");
    return;
  }

  try {
    await mongoose.connect(
      process.env.CONNECTION_STRING + process.env.NODE_ENV,
      {
        useNewUrlParser: true,
        useUnifiedTopology: true
      }
    );
    isConnected = true;
    console.info("MongoDB connected");
  } catch (err) {
    console.error("MongoDB connection error:", err);
    process.exit(1);
  }
};

app.use(morgan(":method :url :status :response-time ms"));

// Every router, by mount path. Anything mounted here is protected unless listed in PUBLIC_ENDPOINTS.
export const apiRouters = {
  // User Authentication for Login Page
  "/auth": authRoutes,
  // User Profile for Profile Page
  "/profile": profileRoutes,
  // Settings Page (Change Profile Picture, Change Email, Change Password, Delete Account)
  "/settings": settingsRoutes,
  // Friends
  "/friends": friendRoutes,
  // Lobby (Classic)
  "/lobby": lobbyRoutes,
  // Lobby (Knowledge)
  "/knowledgelobby": knowledgeLobbyRoutes,
  // Question Requests
  "/questions": questionRoutes,
  // Leaderboard
  "/leaderboard": leaderboardRoutes,
  // Shop
  "/shop": shopRoutes
};

// The only anonymous endpoints, as "METHOD path under /api". A new route is not on this list, so it needs a session.
const PUBLIC_ENDPOINTS = new Set([
  "POST /auth/register",
  "POST /auth/login",
  "POST /auth/logout",
  "POST /auth/forgotpassword",
  "POST /auth/verifyreset",
  "POST /auth/resetpassword",
  "POST /auth/send-verification-email",
  "POST /auth/verify",
  "POST /settings/contact",
  "POST /settings/verify-action",
  "POST /shop/webhook"
]);

// Routers that accept other token types (guest sessions, MFA pre-auth) mount here, before the guard.
const publicRouter = express.Router();
publicRouter.use((req, res, next) =>
  // Express routes "/x/" like "/x", so the match ignores one trailing slash.
  PUBLIC_ENDPOINTS.has(`${req.method} ${req.path.replace(/\/$/, "")}`)
    ? next()
    : next("router")
);
for (const [path, router] of Object.entries(apiRouters))
  publicRouter.use(path, router);
app.use("/api", publicRouter);

app.use("/api", authenticate);
for (const [path, router] of Object.entries(apiRouters))
  app.use(`/api${path}`, router);

export default app;
