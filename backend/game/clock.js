import Lobby from "../models/Lobby.js";
import { getSocketIO } from "../socket.js";
import { tallyWrongAnswers } from "./answerTally.js";
import { judgeNearMisses } from "./judge.js";
import { nextStep } from "./lives.js";
import { recordCrowdAnswers } from "./crowdRecord.js";
import { publicGameState } from "./publicState.js";
import { asPlayed, draw, MODELS } from "./questionBank.js";
import { playsPrompts, questionOfRound } from "./roundQuestion.js";
import { roundStats } from "./roundStats.js";
import { answersOf, formatOf } from "./rules.js";
import { readingFields } from "./quickDraw.js";
import { freshRound, playsMemes, roundSeconds } from "./twentyq.js";
import { isCoop, roundScores } from "./roundScores.js";
import { matchResults, settleMatch } from "./settlement.js";
import { rebadged } from "./playerBadge.js";
import { emitBalances, emitUsers } from "./roomEmits.js";
import {
  INTERMISSION_MS,
  PHASE,
  freshPowerups,
  openedRound,
  markLeftResults,
  resetMatch,
  transitionLobby
} from "./transition.js";
/**
 * The server runs every round: an open round closes at its `closeAt` and a revealed one opens the
 * next round (or ends the match) at its `intermissionEnd`, whether or not any client asks. A timer
 * per lobby does it on time; `sweep` repeats it every SWEEP_MS for lobbies whose timer is gone (the
 * process restarted), so a round is never stranded. Every path calls the same `closeRound` and
 * `openNext`, and their conditional writes make a second caller harmless.
 *
 * One backend instance is a precondition: the timers live in this process, and a second instance
 * would emit only to its own sockets (it needs the Socket.IO Mongo adapter first).
 */
const SWEEP_MS = 15_000;
// A close or open that lost a race with an answer or another caller reads the lobby again, a few
// times at most; the next sweep picks up what is left.
export const MAX_ATTEMPTS = 3;
const timers = new Map();

// Every frame that carries game state goes through publicGameState, never the stored document.
export const emitState = (lobbyId, lobby) =>
  getSocketIO()
    .to(lobbyId)
    .emit("updateState", {
      gameState: publicGameState(lobby),
      serverNow: new Date()
    });

// The filter a write needs to apply only to the round it was computed from: still open, with no
// write of any kind (an answer, an unlock, a power-up) since `lobby` was read, because every
// write bumps `gameState.v` (null also matches a missing counter). A counter stands in for the
// state itself: a stored document only equals another with its fields in the same order, and a
// username made of digits changes the order a read-back object has.
export const roundSnapshot = ({ gameState }) => ({
  phase: PHASE.OPEN,
  round: gameState.round,
  "gameState.v": gameState.v ?? null
});

// A close because the time is up also needs the close time to be the one that was read, so Add Time
// landing in between makes it lose and re-read. The close on the last answer is early on purpose.
const dueSnapshot = (lobby) => ({
  ...roundSnapshot(lobby),
  "gameState.closeAt": lobby.gameState.closeAt
});
/**
 * Scores the open round once, moves the lobby to CLOSED with its intermission and tells the
 * players. Returns the closed lobby, or null when the lobby no longer matches `snapshot` (by
 * default the round and answers `lobby` was read with). A Knowledge round with near misses may
 * first wait for the judge: at most two asks (about 4 s), when the first account has no call left
 * and the next player's is tried.
 */
export async function closeRound(
  lobby,
  now = new Date(),
  snapshot = roundSnapshot(lobby)
) {
  const { lobbyId, gameState } = lobby;
  // A round closed late (a restart) is scored as if it closed at its deadline.
  const deadline = new Date(gameState.deadlineAt ?? now);
  const accepted = await judgeNearMisses(lobby);
  // Waiting for the judge, in this attempt or one before it, never shortens the reveal.
  const revealFrom = accepted
    ? Math.max(now.getTime(), Date.now())
    : now.getTime();
  const closed = await transitionLobby(
    lobbyId,
    snapshot,
    { phase: PHASE.CLOSED, round: gameState.round },
    {
      $set: {
        ...roundScores(lobby, deadline < now ? deadline : now, accepted),
        "gameState.intermissionEnd": new Date(revealFrom + INTERMISSION_MS),
        lastActivity: now
      }
    }
  );
  if (!closed) return null;
  emitState(lobbyId, closed);
  // A guest can replay at will, so a guest's answers never shape the question's figures.
  if (!lobby.guest) recordRound(lobby, now);
  arm(closed);
  return closed;
}

// What a closed round teaches. No caller awaits it: each write guards itself.
function recordRound(lobby, now) {
  if (playsPrompts(lobby)) {
    recordCrowdAnswers(lobby, now);
    return;
  }
  // A hidden meme is no bank question: it has no figures and no typed answers to tally.
  if (playsMemes(lobby)) return;
  const { gameType, players, gameState } = lobby;
  const options = answersOf(Object.keys(players), gameState.answers ?? {});
  recordPlay(lobby, options, now);
  if (formatOf(gameType) === "knowledge")
    tallyWrongAnswers(options, gameState.question, now);
}

// Adds the closed round to its question's play statistics. The caller does not await it, and one
// guard covers a throw while building the update as well as a failed write: neither holds up or
// undoes a close that is already stored. Only the close that moved the round gets here.
async function recordPlay({ gameType, gameState }, options, now) {
  try {
    const { question } = gameState;
    const format = formatOf(gameType);
    const { answered, correct, picks } = roundStats(options, question, format);
    const inc = { "stats.answered": answered, "stats.correct": correct };
    for (const [option, n] of Object.entries(picks)) {
      inc[`stats.picks.${option}`] = n;
    }
    await MODELS[format].updateOne(asPlayed(format, question), {
      $inc: inc,
      $set: { "stats.lastShownAt": now }
    });
  } catch (error) {
    console.error("Question statistics failed", error);
  }
}

// What the next round starts from: each player's marks of the finished round cleared, one field
// per player, so a write never replaces a map another request changed.
const clearedRoundMarks = (usernames) =>
  Object.fromEntries(
    usernames.flatMap((name) => {
      const path = `gameState.playerStates.${name}`;
      return [
        [`${path}.correctScore`, 0],
        [`${path}.streakBonus`, 0],
        [`${path}.ready`, false],
        [`${path}.extraMs`, 0],
        [`${path}.powerups`, freshPowerups()]
      ];
    })
  );

// Pays the match and returns the lobby to waiting; a repeat after a crash pays nothing more.
async function finishMatch(lobby, here, now) {
  // Everyone on the roster is paid exactly once, whoever is still in the lobby.
  const credited = await settleMatch(lobby, now);
  emitBalances(credited);
  // A repeat after a crash credits nobody, so those results show no XP.
  const results = matchResults(lobby, now);
  for (const { username, xp } of credited) {
    if (xp) results[username].xp = xp;
  }

  const reset = await transitionLobby(
    lobby.lobbyId,
    here,
    { phase: PHASE.LOBBY, round: 0 },
    [
      ...resetMatch(now),
      // What this match showed, as ids: the next meme draw of the same lobby skips them.
      {
        $set: {
          "gameState.lastPrompts": {
            $literal: (lobby.gameState.promptDocs ?? []).map((m) => m._id)
          }
        }
      },
      {
        $unset: [
          "gameState.suddenDeath",
          "gameState.promptDocs",
          "gameState.reveal",
          "gameState.twentyq"
        ]
      },
      // A level reached in this match shows in the waiting lobby.
      rebadged(credited),
      // Usernames are data here, never pipeline expressions.
      {
        $set: {
          "gameState.lastMatch": { $literal: results }
        }
      },
      markLeftResults
    ]
  );
  if (!reset) return null;
  arm(reset);
  // The status last: it switches the screens to the waiting lobby, which needs the results already.
  emitState(lobby.lobbyId, reset);
  emitUsers(lobby.lobbyId, reset);
  getSocketIO().to(lobby.lobbyId).emit("updateStatus", { status: "waiting" });
  return reset;
}

// Opens the next round with its question and a fresh clock; a caller that read an earlier round
// moves nothing. A sudden-death question is `drawn` now, and the same write records its id, so a
// second caller cannot add another.
async function openNextRound(lobby, here, now, drawn) {
  const { gameState } = lobby;
  const prompts = playsPrompts(lobby);
  const question = drawn ?? (await questionOfRound(lobby, gameState.round));
  const next = await transitionLobby(
    lobby.lobbyId,
    here,
    { phase: PHASE.OPEN, round: gameState.round + 1 },
    {
      $set: {
        ...clearedRoundMarks(Object.keys(gameState.playerStates)),
        ...openedRound(now, roundSeconds(lobby)),
        ...readingFields(lobby, question),
        "gameState.question": question,
        ...(prompts && { "gameState.reveal": [] }),
        ...(playsMemes(lobby) && freshRound()),
        "gameState.answers": {},
        "gameState.locked": {},
        ...(isCoop(lobby) && {
          "gameState.team.teamCorrectScore": 0,
          "gameState.team.teamStreakBonus": 0
        }),
        ...(drawn && { "gameState.suddenDeath": true }),
        lastActivity: now
      },
      ...(drawn && { $push: { "gameState.questionIds": drawn._id } })
    }
  );
  if (!next) return null;
  arm(next);
  emitState(lobby.lobbyId, next);
  return next;
}

// A sudden-death question is one the match has not used; with none left, those still in share
// first place.
async function openSuddenRound(lobby, here, now) {
  const { difficulty, categories, community } = lobby.gameSettings;
  const { question } = await draw({
    type: formatOf(lobby.gameType),
    count: 1,
    difficulty,
    categories,
    community,
    exclude: lobby.gameState.questionIds
  });
  return question
    ? openNextRound(lobby, here, now, question)
    : finishMatch(lobby, here, now);
}
/**
 * Ends the intermission of a revealed round: opens the next round, or pays the match and returns
 * the lobby to waiting after the last one. Returns the lobby after the move, or null when the
 * lobby moved already.
 */
export function openNext(lobby, now = new Date()) {
  const { gameState } = lobby;
  const here = {
    phase: PHASE.CLOSED,
    round: gameState.round,
    "gameState.startedAt": gameState.startedAt ?? null
  };
  const step = nextStep(lobby);
  if (step === "end") return finishMatch(lobby, here, now);
  return step === "sudden"
    ? openSuddenRound(lobby, here, now)
    : openNextRound(lobby, here, now);
}

// When the lobby next needs the server: an open round closes, a revealed one moves on.
const dueAt = ({ phase, closeAt, intermissionEnd }) =>
  ({ [PHASE.OPEN]: closeAt, [PHASE.CLOSED]: intermissionEnd })[phase] ?? null;
export const isDue = ({ gameState }, now = new Date()) => {
  const at = dueAt(gameState);
  return at !== null && new Date(at) <= now;
};
/**
 * Closes or advances `lobby` if it is due and returns the lobby as it is afterwards (null when it
 * is gone). A lobby that is not due gets its timer set again, so a deadline moved later (Add Time)
 * is followed.
 */
export async function runDue(lobby, now = new Date()) {
  let current = lobby;
  for (let attempt = 1; current; attempt++) {
    if (!isDue(current, now)) {
      arm(current);
      return current;
    }
    const moved =
      current.gameState.phase === PHASE.OPEN
        ? await closeRound(current, now, dueSnapshot(current))
        : await openNext(current, now);
    if (moved) return moved;
    if (attempt === MAX_ATTEMPTS) {
      arm(current);
      return current;
    }
    current = await Lobby.collection.findOne({ lobbyId: current.lobbyId });
  }
  return null;
}
/** Reads the lobby and runs what is due on it. */
export async function tick(lobbyId, now = new Date()) {
  const lobby = await Lobby.collection.findOne({ lobbyId });
  return lobby && runDue(lobby, now);
}
/** Runs what is due on a lobby; a clock that fails is logged and never fails the caller's request. */
export const tryTick = (lobbyId) =>
  tick(lobbyId).catch((error) => console.error("Round tick failed", error));
/** Sets the one timer a lobby needs, for the next time it is due, and drops the one before it. */
export function arm({ lobbyId, gameState }) {
  clearTimeout(timers.get(lobbyId));
  timers.delete(lobbyId);
  const at = dueAt(gameState);
  if (at === null) return;
  const timer = setTimeout(
    () => {
      timers.delete(lobbyId);
      tick(lobbyId).catch((error) =>
        console.error("Round timer failed", error)
      );
    },
    Math.max(0, new Date(at).getTime() - Date.now())
  );
  // A timer never keeps the process alive; the lobbies are in the database.
  timer.unref();
  timers.set(lobbyId, timer);
}
/** The lobbies whose round is open past its close time or revealed past its intermission. */
export const dueFilter = (now) => ({
  $or: [
    { "gameState.phase": PHASE.OPEN, "gameState.closeAt": { $lte: now } },
    {
      "gameState.phase": PHASE.CLOSED,
      "gameState.intermissionEnd": { $lte: now }
    }
  ]
});

// Runs tick on each lobby `filter` finds. Only ids are read: tick reads the lobby again, so a
// timer is never set from a copy that another request has outdated since.
async function tickEach(filter, now) {
  const lobbies = await Lobby.collection
    .find(filter, { projection: { lobbyId: 1 } })
    .toArray();
  for (const { lobbyId } of lobbies) {
    try {
      await tick(lobbyId, now);
    } catch (error) {
      console.error(`Round sweep failed for lobby ${lobbyId}`, error);
    }
  }
}
/** Runs what is due on the lobbies that are due. */
export const sweep = (now = new Date()) => tickEach(dueFilter(now), now);
/** Runs what is due on every running lobby and sets the timers of the rest. */
const sweepAll = () =>
  tickEach(
    { "gameState.phase": { $in: [PHASE.OPEN, PHASE.CLOSED] } },
    new Date()
  );

let sweepInterval;
/**
 * Starts the clock: one pass over every running lobby, which also sets their timers after a
 * restart, then a sweep of the due ones on an interval. Resolves when the first pass is done.
 */
export function startClock() {
  const log = (error) => console.error("Round sweep failed", error);
  sweepInterval = setInterval(() => sweep().catch(log), SWEEP_MS);
  sweepInterval.unref();
  return sweepAll().catch(log);
}
/** Stops the sweep and every timer; the lobbies stay in the database for the next start. */
export function stopClock() {
  clearInterval(sweepInterval);
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
}
