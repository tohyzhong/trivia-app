// Seeds the disposable end-to-end database: drops it, loads the question bank and
// creates verified accounts, power-up stock and a few finished matches.
// Env: CONNECTION_STRING (ends in "/", local host only), NODE_ENV=e2e, E2E_PASSWORD.
// The backend opens CONNECTION_STRING + NODE_ENV, so that is the database dropped here.
// Run from anywhere: node backend/scripts/seed-e2e.js
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import User from "../models/User.js";
import Profile from "../models/Profile.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { buildAnswerNames } from "../game/answerNames.js";
import { encryptSecret } from "../utils/mfaCrypto.js";
import { E2E_STAFF_MFA_SECRET } from "./e2eStaffSecret.js";

const LOCAL_HOSTS = ["127.0.0.1", "localhost"];
const QUESTION_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "questiondata"
);

const ACCOUNTS = [
  ...[1, 2, 3, 4, 5, 6].map((n) => ({
    username: `qaplayer${n}`,
    role: "user"
  })),
  { username: "qaadmin1", role: "admin" },
  { username: "qasuper1", role: "superadmin" }
];

const refuse = (reason) =>
  new Error(`seed refuses the connection string: ${reason}`);

// Returns the URI of the e2e database the backend would open; refuses anything else, because
// the seed drops the whole database.
export function e2eDatabaseUri({ CONNECTION_STRING = "", NODE_ENV = "" }) {
  let url;
  try {
    url = new URL(CONNECTION_STRING + NODE_ENV);
  } catch {
    throw refuse("not a valid URL");
  }
  if (url.protocol !== "mongodb:" || !LOCAL_HOSTS.includes(url.hostname)) {
    throw refuse(`host "${url.hostname}" is not local`);
  }
  if (url.pathname !== "/e2e" || url.search || url.hash) {
    throw refuse('it must be a local URL ending in "/" and NODE_ENV=e2e');
  }
  return url.href;
}

const stats = (correct, total, score, wonMatches, totalMatches) => ({
  correct,
  total,
  score,
  wonMatches,
  totalMatches
});

function leaderboardStats(rank) {
  const mode = () => ({
    overall: stats(30 - rank, 40, 3000 - rank * 400, 3 - rank, 5),
    General: { correct: 20 - rank, total: 25 }
  });
  const format = () => ({
    solo: mode(),
    coop: mode(),
    versus: mode(),
    overall: mode()
  });
  return { classic: format(), knowledge: format() };
}

function finishedMatches(username, rank) {
  const answerHistory = { 1: "correct", 2: "wrong", 3: "correct" };
  const entry = (type, state, color, daysAgo) => ({
    type,
    state,
    totalPlayed: 3,
    correctNumber: 2,
    date: new Date(Date.now() - daysAgo * 86_400_000),
    difficulty: 1,
    categoryStats: { General: { correct: 2, total: 3 } },
    answerHistory,
    playerScoreSummary: { [username]: { correct: 2, score: 900 - rank * 100 } },
    color,
    teamScore: 0,
    teamAnswerHistory: {}
  });
  return [
    entry("solo-classic", "solo", "solo", 2),
    entry("versus-classic", "1st", "win", 1)
  ];
}

export async function loadQuestions() {
  const files = fs.readdirSync(QUESTION_DIR).filter((f) => f.endsWith(".json"));
  for (const file of files) {
    const rows = JSON.parse(fs.readFileSync(path.join(QUESTION_DIR, file)));
    await (
      file.startsWith("Classic") ? ClassicQuestion : KnowledgeQuestion
    ).insertMany(rows);
  }
  // Suggestions are made of the approved questions' answers only, and the community test questions
  // are unapproved: this one lets a spec pick the community answer "Correct Answer" from the list.
  await KnowledgeQuestion.create({
    question: "https://i.redd.it/vlflelx8hp6e1.jpg",
    correctOption: "Correct Answer",
    difficulty: 1,
    approved: true,
    createdBy: "tohyzhong"
  });
}

// Staff accounts sign in with a second factor, so the seeded ones hold the shared test secret
// (encrypted under the key the seeding process is configured with, like the backend's own).
export const secondFactorOf = (role) =>
  role === "user"
    ? {}
    : { mfa: { secret: encryptSecret(E2E_STAFF_MFA_SECRET), enabled: true } };

async function seedAccounts(password) {
  const hash = await bcrypt.hash(password, 10);
  for (const [index, { username, role }] of ACCOUNTS.entries()) {
    await User.create({
      email: `${username}@example.test`,
      username,
      password: hash,
      previousPasswords: [hash],
      verified: true,
      role,
      ...secondFactorOf(role)
    });
    const ranked = role === "user" && index < 3;
    await Profile.create({
      username,
      currency: 5000,
      powerups: { hintBoosts: 10, addTimes: 10, doublePoints: 10 },
      matchHistory: ranked ? finishedMatches(username, index + 1) : [],
      leaderboardStats: ranked ? leaderboardStats(index + 1) : undefined,
      reports: {}
    });
  }
}

async function seed(env) {
  if (!env.E2E_PASSWORD) throw new Error("E2E_PASSWORD is not set");
  await mongoose.connect(e2eDatabaseUri(env), {
    serverSelectionTimeoutMS: 5000
  });
  try {
    if (mongoose.connection.name !== "e2e") {
      throw new Error(`seed would drop database "${mongoose.connection.name}"`);
    }
    await mongoose.connection.dropDatabase();
    await loadQuestions();
    await buildAnswerNames();
    await seedAccounts(env.E2E_PASSWORD);
    console.log(`seeded ${ACCOUNTS.length} accounts into database e2e`);
  } finally {
    await mongoose.disconnect();
  }
}

// real paths on both sides: a symlink or a drive-letter case change must not turn the seed into a no-op
const isMain = (entry) =>
  entry !== undefined &&
  fs.realpathSync.native(entry) ===
    fs.realpathSync.native(fileURLToPath(import.meta.url));

if (isMain(process.argv[1])) {
  seed(process.env).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
