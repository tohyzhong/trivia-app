// Seeds the disposable end-to-end database: drops it, loads the question bank and
// creates verified accounts, power-up stock and a few finished matches.
// Env: CONNECTION_STRING (ends in "/", local host only), NODE_ENV=e2e, E2E_PASSWORD.
// The backend opens CONNECTION_STRING + NODE_ENV, so that is the database dropped here.
// Run from anywhere: node backend/scripts/seed-e2e.js
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import sharp from "sharp";
import User from "../models/User.js";
import Profile from "../models/Profile.js";
import AnswerTally from "../models/AnswerTally.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import TrendSuggestion from "../models/TrendSuggestion.js";
import Prompt from "../models/Prompt.js";
import { buildAnswerNames } from "../game/answerNames.js";
import { dayOf, ensurePuzzle } from "../game/daily.js";
import DailyAttempt from "../models/DailyAttempt.js";
import DailyPuzzle from "../models/DailyPuzzle.js";
import { encryptSecret } from "../utils/mfaCrypto.js";
import { savePicture } from "../utils/pictures.js";
import { E2E_STAFF_MFA_SECRET } from "./e2eStaffSecret.js";
import { isMain } from "./isMain.js";
import { seedQuestions } from "./seed.js";
import bankSample from "./fixtures/bank-sample.json" with { type: "json" };
// Invented prompts: the database starts with none, and the crowd journey needs some.
import prompts from "./fixtures/prompts.json" with { type: "json" };

const LOCAL_HOSTS = ["127.0.0.1", "localhost"];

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

// The daily puzzle is made of uploaded pictures only, so one question shows a picture stored here.
async function seedPictureQuestion() {
  const [width, height] = [320, 240];
  // Colours that change across and down, so the stages of the puzzle differ.
  const pixels = Uint8Array.from({ length: width * height * 3 }, (_, i) => {
    const at = Math.floor(i / 3);
    return [(at % width) % 256, Math.floor(at / width), 160][i % 3];
  });
  const bytes = await sharp(pixels, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
  await KnowledgeQuestion.create({
    question: await savePicture({
      bytes,
      declared: "image/png",
      kind: "question"
    }),
    correctOption: "Daily Gradient",
    difficulty: 1,
    approved: true,
    createdBy: "tohyzhong"
  });
}

const cornerQuestion = (name, fields) => ({
  question: `Corpus signal question ${name}?`,
  options: ["A", "B", "C", "D"],
  correctOption: 1,
  explanation: "Seeded to raise a corpus signal.",
  category: "General",
  difficulty: 1,
  approved: true,
  ...fields
});

// Play figures of 100 answers, the wrong ones spread over the other three options.
const playedStats = (correct) => {
  const each = Math.floor((100 - correct) / 3);
  return {
    answered: 100,
    correct,
    lastShownAt: new Date(),
    picks: { 1: correct, 2: each, 3: each, 4: 100 - correct - 2 * each }
  };
};

// What the admin's corpus signals tab lists: 25 questions labelled by how often they are answered
// right, except the easiest and the hardest, which have each other's label; one whose players pick
// another option than the keyed one; one no match ever showed; and a Knowledge question whose
// name players misspell. The last keeps difficulty 1, so a match can be limited to draw it.
async function seedCorpusSignals() {
  const ranked = Array.from({ length: 25 }, (_, i) =>
    cornerQuestion(i + 1, {
      difficulty: i === 0 ? 5 : i === 24 ? 1 : Math.floor(i / 5) + 1,
      stats: playedStats(97 - 2 * i)
    })
  );
  const wrongKey = cornerQuestion("with a wrong key", {
    difficulty: 5,
    stats: {
      answered: 40,
      correct: 5,
      lastShownAt: new Date(),
      picks: { 1: 5, 2: 3, 3: 30, 4: 2 }
    }
  });
  const unplayed = cornerQuestion("nobody was asked", {
    _id: mongoose.Types.ObjectId.createFromTime(
      Math.floor(Date.now() / 1000) - 400 * 86_400
    )
  });
  await ClassicQuestion.insertMany([...ranked, wrongKey, unplayed]);

  const target = await KnowledgeQuestion.create({
    question: "https://i.redd.it/vlflelx8hp6e1.jpg",
    correctOption: "E2E Alias Target",
    difficulty: 1,
    approved: true,
    createdBy: "tohyzhong"
  });
  await AnswerTally.insertMany(
    ["e2e alias targte", "e2e alias targt", "e2e aliaz target"].map((norm) => ({
      questionId: target._id,
      norm,
      sample: norm,
      count: 3,
      nearMiss: true,
      lastAt: new Date()
    }))
  );
}

// What the admin's Trending tab lists: a name for each browser project to write a question from.
async function seedTrends() {
  const at = new Date();
  await TrendSuggestion.insertMany(
    ["E2E Trend Desktop", "E2E Trend Phone"].map((name, index) => ({
      imgflipId: `e2e-${index + 1}`,
      name,
      norm: name.toLowerCase(),
      rank: index + 1,
      firstSeenAt: at,
      lastSeenAt: at
    }))
  );
}

export async function loadQuestions() {
  // The bank files are left out: the specs count on the same categories whatever that folder holds.
  // The sample stands in for them, for the spec that plays an imported category.
  await seedQuestions({ banks: false });
  await ClassicQuestion.insertMany(bankSample);
  await Prompt.insertMany(prompts);
  // Suggestions are made of the approved questions' answers only, and the community test questions
  // are unapproved: this one lets a spec pick the community answer "Correct Answer" from the list.
  await KnowledgeQuestion.create({
    question: "https://i.redd.it/vlflelx8hp6e1.jpg",
    correctOption: "Correct Answer",
    difficulty: 1,
    approved: true,
    createdBy: "tohyzhong"
  });
  await seedPictureQuestion();
  await seedCorpusSignals();
  await seedTrends();
}

// A past day for the archive, already solved by the two accounts the daily journey signs in as. A
// puzzle is only ever built for today or tomorrow, so today's is built and moved back a day.
export async function seedPastDay() {
  const today = dayOf(Date.now());
  const date = dayOf(Date.now() - 86_400_000);
  if (!(await ensurePuzzle(today))) return;
  await DailyPuzzle.updateOne({ date: today }, { date });
  for (const user of ["qaplayer1", "qaplayer2"])
    await DailyAttempt.create({
      date,
      user,
      guesses: [{ text: "Daily Gradient", near: false }],
      status: "won",
      doneAt: new Date()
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
      coins: { earned: 0, bought: 5000 },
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
    // Built again: loadQuestions adds a question after seedQuestions built the names.
    await buildAnswerNames();
    await seedAccounts(env.E2E_PASSWORD);
    await seedPastDay();
    console.log(`seeded ${ACCOUNTS.length} accounts into database e2e`);
  } finally {
    await mongoose.disconnect();
  }
}

if (isMain(import.meta.url)) {
  seed(process.env).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
