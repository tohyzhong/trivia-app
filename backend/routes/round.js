import Lobby from "../models/Lobby.js";
import { getSocketIO } from "../socket.js";
import { ownSelection } from "../game/publicState.js";
import { emitState, isDue, openNext, tryTick } from "../game/clock.js";
import { canFinishEarly, finishEarly } from "../game/earlyFinish.js";
import { PHASE, writeLobby } from "../game/transition.js";
import { ANSWERED_LOBBIES } from "../game/rulesets.js";
import { playsMemes } from "../game/twentyq.js";
import { schemas, validate } from "../utils/validate.js";

const advanceGuards = [validate({ body: schemas.advance })];
const lockGuards = [validate({ body: schemas.lock })];
// The answer to a Ready whose round the lobby has already left.
const ROUND_ADVANCED = [200, { message: "Round already advanced." }];

/**
 * Locks a stored answer in, or unlocks it, in one conditional write. Locking needs an answer;
 * unlocking counts as a change to the answers, so a close that was decided on the lock that has
 * just been taken back loses its write.
 */
function writeLock({ lobbyId, username, round, locked }, now) {
  return writeLobby(
    {
      lobbyId,
      ...ANSWERED_LOBBIES,
      "gameState.phase": PHASE.OPEN,
      "gameState.round": round,
      "gameState.closeAt": { $gt: now },
      [`players.${username}`]: { $exists: true },
      ...(locked && { [`gameState.answers.${username}`]: { $exists: true } })
    },
    {
      $set: { [`gameState.locked.${username}`]: locked, lastActivity: now }
    }
  );
}

/** Answers why writeLock changed nothing. */
async function rejectLock(res, { lobbyId, username, round }, now) {
  const lobby = await Lobby.collection.findOne(
    { lobbyId, [`players.${username}`]: { $exists: true } },
    {
      projection: {
        gameSettings: 1,
        "gameState.phase": 1,
        "gameState.round": 1,
        "gameState.closeAt": 1,
        [`gameState.answers.${username}`]: 1
      }
    }
  );
  if (!lobby) {
    return res.status(404).json({ message: "Lobby or player not found." });
  }
  if (playsMemes(lobby)) {
    return res.status(409).json({ message: "Name the meme with Guess." });
  }
  const { phase, round: current, closeAt, answers } = lobby.gameState;
  if (phase === PHASE.LOBBY) {
    return res.status(409).json({ message: "The game has not started." });
  }
  if (phase === PHASE.CLOSED || round !== current) {
    return res.status(409).json({ message: "That round is over." });
  }
  if (new Date(closeAt) <= now) {
    // A late request is the moment to close a round whose timer was lost.
    await tryTick(lobbyId);
    return res.status(409).json({ message: "Time is up." });
  }
  return res.status(409).json({
    message: answers?.[username] ? "Could not lock in." : "Answer first."
  });
}

async function lockIn(req, res) {
  try {
    const { lobbyId } = req.params;
    const { round, locked } = req.body;
    const { username } = req.user;
    const now = new Date();

    const lobby = await writeLock({ lobbyId, username, round, locked }, now);
    if (!lobby) {
      return await rejectLock(res, { lobbyId, username, round }, now);
    }

    const own = ownSelection(lobby, username);
    getSocketIO().to(`user:${username}`).emit("ownSelection", own);
    // The last player present to lock in closes the round. A request that lost the close to
    // another emits nothing: the winner's frame is the newer one.
    const closed = await finishEarly(lobby, now);
    if (!canFinishEarly(lobby)) emitState(lobbyId, lobby);
    let message = locked ? "Answer locked in." : "Answer unlocked.";
    if (closed) message = "All players locked in. Answer revealed.";
    return res.status(200).json({ message, ownSelection: own });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error locking in." });
  }
}

// Why an advance from `player` marks nothing, as [status, body], or null when it may mark.
function advanceRefusal(lobby, player, from) {
  const { gameState } = lobby;
  if (!Object.hasOwn(lobby.players, player)) {
    return [400, { message: "Player not found in game state" }];
  }
  // Players' countdowns end together: an advance from a round the lobby has left, or from a
  // match that has reset, finds its work done.
  // A lobby between matches has no round to advance, and finishing one would settle a match that was never played.
  if (gameState.phase === PHASE.LOBBY) {
    return from === undefined
      ? [409, { message: "The lobby is not in a match." }]
      : ROUND_ADVANCED;
  }
  if (from !== undefined && from < gameState.round) return ROUND_ADVANCED;
  if (gameState.phase !== PHASE.CLOSED) {
    return [
      409,
      { message: "Not allowed to advance lobby while question is ongoing" }
    ];
  }
  return null;
}

// Marks `player` ready in the round `lobby` was read at. Judged on the lobby this write produced,
// so of two players who advance together at least one sees both marks; a request that read an
// earlier round moves nothing (null).
function markPlayerReady(lobby, player) {
  const { lobbyId, gameState } = lobby;
  return writeLobby(
    {
      lobbyId,
      "gameState.phase": PHASE.CLOSED,
      "gameState.round": gameState.round,
      "gameState.startedAt": gameState.startedAt ?? null
    },
    { $set: { [`gameState.playerStates.${player}.ready`]: true } }
  );
}

// Opens the next round when `current` (the lobby with the caller's mark) allows it. The winner of
// the move tells the players; a request that lost it emits nothing.
async function advanceIfAllowed(current, now) {
  if (isDue(current, now)) await openNext(current, now);
  else if (canFinishEarly(current)) await finishEarly(current, now);
  else emitState(current.lobbyId, current);
}

// Marks the caller ready for the next round; the next round opens once every player present is
// ready, or when the intermission ends.
async function markReady(req, res) {
  try {
    const { lobbyId } = req.params;
    const player = req.user.username;

    const lobby = await Lobby.collection.findOne({ lobbyId });
    if (!lobby) {
      return res.status(404).json({ message: "Lobby not found" });
    }
    const refused = advanceRefusal(lobby, player, req.body.round);
    if (refused) return res.status(refused[0]).json(refused[1]);

    const now = new Date();
    const current = await markPlayerReady(lobby, player);
    if (!current) return res.status(ROUND_ADVANCED[0]).json(ROUND_ADVANCED[1]);
    await advanceIfAllowed(current, now);
    return res.status(200).json({ message: "Marked as ready." });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error marking ready." });
  }
}

/**
 * Adds the routes of a running round, what a player does between the clock's own moves, to the
 * lobby router. They are registered on it directly so the route table lists them.
 */
export function addRoundRoutes(router) {
  router.post("/lock/:lobbyId", lockGuards, lockIn);
  router.post("/intermission-ready/:lobbyId", advanceGuards, markReady);
}
