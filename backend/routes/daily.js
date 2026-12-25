import express from "express";
import { z } from "zod";
import {
  countFinishedDays,
  dailyRecord,
  dayOf,
  ensurePuzzle,
  firstDay,
  highestStage,
  isCalendarDate,
  puzzleNumber,
  questionOf,
  shareText,
  shownDays
} from "../game/daily.js";
import { isNearAnswer } from "../game/nearMiss.js";
import { emitBalance } from "../game/roomEmits.js";
import { rebadgeLobbies } from "../game/playerBadge.js";
import { isCorrect } from "../game/rules.js";
import { grantXp } from "../game/settlement.js";
import DailyAttempt from "../models/DailyAttempt.js";
import DailyPuzzle from "../models/DailyPuzzle.js";
import {
  requireNotGameBanned,
  requireVerifiedOrGuest
} from "./authMiddleware.js";
import { BLOCKED_MESSAGE, isAllowed } from "../utils/textSafety.js";
import { validate } from "../utils/validate.js";

const router = express.Router();
const guards = [requireNotGameBanned, requireVerifiedOrGuest];

const NO_PUZZLE_TODAY = "No puzzle today.";
const NOT_FOUND = "Puzzle not found.";
const ACCOUNTS_ONLY = "Create an account to play past puzzles.";
const GUEST_PLAY_KEPT_MS = 2 * 86_400_000;
const MAX_GUESSES = 6;

const BAD_GUESS = "A guess is 1 to 100 characters.";
const guessBody = z.strictObject({
  text: z
    .string(BAD_GUESS)
    .trim()
    .min(1, BAD_GUESS)
    .max(100, BAD_GUESS)
    .refine(isAllowed, BLOCKED_MESSAGE)
});

const BAD_PAGE = "Invalid archive page.";
const archiveQuery = z.strictObject({
  before: z.string().refine(isCalendarDate, BAD_PAGE).optional(),
  limit: z
    .string()
    .regex(/^([1-9]|[12]\d|30)$/, BAD_PAGE)
    .optional()
});
const ARCHIVE_PAGE = 30;

const refuse = (res, status, message) => res.status(status).json({ message });

// Why this player may not ask for the day, as a status and a message, or null.
function dayRefusal(date, today, user) {
  if (!isCalendarDate(date) || date > today || date < firstDay())
    return [404, NOT_FOUND];
  return user.guest && date !== today ? [403, ACCOUNTS_ONLY] : null;
}

/**
 * Finds the puzzle the request names ("today" when it names none) for a player who may see it, and
 * leaves `date`, `today` and `question` on `res.locals`.
 */
async function openPuzzle(req, res, next) {
  const today = dayOf(Date.now());
  const date = req.params.date ?? today;
  const refusal = dayRefusal(date, today, req.user);
  if (refusal) return refuse(res, ...refusal);

  // A read writes nothing, so only a guess may make a puzzle the scheduled step has not made.
  const puzzle =
    req.method === "POST" && date === today
      ? await ensurePuzzle(date)
      : await DailyPuzzle.findOne({ date }, { stages: 0 }).lean();
  const question = puzzle && (await questionOf(puzzle));
  if (!question)
    return date === today
      ? refuse(res, 503, NO_PUZZLE_TODAY)
      : refuse(res, 404, NOT_FOUND);
  Object.assign(res.locals, { date, today, question });
  next();
}

// The player's play of a day as stored; one with no guess yet is not stored.
const findAttempt = async (date, { username }) =>
  (await DailyAttempt.findOne({ date, user: username }).lean()) ?? {
    status: "playing",
    guesses: []
  };

// The same, stored now if this is its first guess.
const beginAttempt = (date, { username, guest }) =>
  DailyAttempt.findOneAndUpdate(
    { date, user: username },
    {
      $setOnInsert: {
        guesses: [],
        status: "playing",
        ...(guest && {
          expireAt: new Date(Date.now() + GUEST_PLAY_KEPT_MS)
        })
      }
    },
    { upsert: true, returnDocument: "after" }
  ).lean();

// The answer and the text to share are only in the reply of a finished puzzle.
async function replyOf(user, attempt, { date, today, question }) {
  const number = puzzleNumber(date, firstDay());
  return {
    date,
    number,
    status: attempt.status,
    guesses: attempt.guesses.map(({ text, near }) => ({ text, near })),
    stage: highestStage(attempt),
    ...(attempt.status !== "playing" && {
      answer: String(question.correctOption),
      share: shareText(number, attempt)
    }),
    ...(!user.guest && { daily: await dailyRecord(user.username, today) })
  };
}

async function show(req, res) {
  const attempt = await findAttempt(res.locals.date, req.user);
  res.json(await replyOf(req.user, attempt, res.locals));
}

// A finished puzzle of its own day notes, for an account, what it is worth in experience and that
// its record has yet to count it.
const closing = (won, { date, today }, guest) => ({
  doneAt: new Date(),
  ...(!guest &&
    date === today && {
      uncounted: true,
      xp: {
        key: `daily:${date}`,
        answered: 1,
        total: 1,
        correct: won ? 1 : 0
      }
    })
});

/**
 * Adds one guess to the play as it was read, so a guess is only ever judged against the grid its
 * player saw; null when the play has moved on since.
 */
function addGuess(attempt, text, day, guest) {
  const read = attempt.guesses.length;
  const won = isCorrect("knowledge", text, day.question);
  const last = read === MAX_GUESSES - 1;
  const status = won ? "won" : last ? "lost" : "playing";
  return DailyAttempt.findOneAndUpdate(
    {
      _id: attempt._id,
      status: "playing",
      [`guesses.${read}`]: { $exists: false },
      ...(read > 0 && { [`guesses.${read - 1}`]: { $exists: true } })
    },
    {
      $push: {
        guesses: { text, near: isNearAnswer(text, day.question) }
      },
      $set: {
        status,
        ...(status !== "playing" && closing(won, day, guest))
      }
    },
    { returnDocument: "after" }
  ).lean();
}

// Only the request whose guess finished the puzzle comes here, and no later one may: the account
// keeps its newest 50 result keys only, so granting again could pay a puzzle twice. A grant that
// fails is therefore lost, and logged with what it takes to repair it by hand.
async function payXp(username, { doneAt, xp: { key, ...figures } }) {
  let credited;
  try {
    // dated by the finish: the day may have turned since
    credited = await grantXp(username, key, figures, doneAt);
  } catch (error) {
    console.error(
      `No XP for ${username}, key ${key}, ${JSON.stringify(figures)}:`,
      error
    );
  }
  // only level coins move the balance
  if (credited?.xp?.levelCoins) emitBalance(username, credited.currency);
  if (credited?.xp?.levelUps.length)
    await rebadgeLobbies(username, credited.badge);
}

async function guess(req, res) {
  const attempt = await beginAttempt(res.locals.date, req.user);
  const open = attempt.status === "playing";
  const saved =
    open &&
    (await addGuess(attempt, req.body.text, res.locals, req.user.guest));
  // After a refused guess too, so a count lost to a stop is made good by any later one.
  // A count that fails is logged, so this guess is still answered; a later one repairs it.
  if (!req.user.guest)
    await countFinishedDays({ user: req.user.username }).catch((error) =>
      console.error("Counting a finished daily puzzle failed:", error)
    );
  if (saved?.xp) await payXp(req.user.username, saved);
  if (!open) return refuse(res, 409, "This puzzle is finished.");
  if (!saved) return refuse(res, 409, "The puzzle changed, try again.");
  res.json(await replyOf(req.user, saved, res.locals));
}

// The stored picture is the last stage, so its bytes go out only as a stage the player may see.
async function showStage(req, res) {
  const n = Number(/^[1-6]$/.exec(req.params.n)?.[0]);
  if (!n) return refuse(res, 404, NOT_FOUND);
  const { date } = res.locals;
  if (n > highestStage(await findAttempt(date, req.user)))
    return refuse(res, 403, "Guess to reveal more of the picture.");
  const puzzle = await DailyPuzzle.findOne(
    { date },
    { stages: { $slice: [n - 1, 1] } }
  );
  // It can be taken down, or gone at midnight, since the route found it.
  if (!puzzle?.stages[0]) return refuse(res, 503, NO_PUZZLE_TODAY);
  res.set({
    "Content-Type": "image/webp",
    "Cache-Control": "private, no-store",
    // The website is another origin, as for every stored picture.
    "Cross-Origin-Resource-Policy": "cross-origin"
  });
  res.send(puzzle.stages[0]);
}

// Past puzzles with the account's own result; `before` of the reply asks for the next page.
async function listArchive(req, res) {
  if (req.user.guest) return refuse(res, 403, ACCOUNTS_ONLY);
  const today = dayOf(Date.now());
  const { before = today, limit = ARCHIVE_PAGE } = req.query;
  const size = Number(limit);
  const days = await shownDays(
    firstDay(),
    before < today ? before : today,
    size + 1
  );
  const page = days.slice(0, size);
  const plays = await DailyAttempt.find(
    { user: req.user.username, date: { $in: page } },
    "date status guesses"
  ).lean();
  const playOf = new Map(plays.map((play) => [play.date, play]));
  res.json({
    puzzles: page.map((date) => ({
      date,
      number: puzzleNumber(date, firstDay()),
      status: playOf.get(date)?.status ?? null,
      guesses: playOf.get(date)?.guesses.length ?? 0
    })),
    before: days.length > size ? page.at(-1) : null
  });
}

router.get("/archive", guards, validate({ query: archiveQuery }), listArchive);
router.get("/today", guards, openPuzzle, show);
router.get("/:date", guards, openPuzzle, show);
router.get("/:date/stage/:n", guards, openPuzzle, showStage);
router.post(
  "/:date/guess",
  guards,
  validate({ body: guessBody }),
  openPuzzle,
  guess
);

export default router;
