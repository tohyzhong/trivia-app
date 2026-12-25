// @ts-check
import Lobby from "../models/Lobby.js";
import { boundedChatPipeline, systemLine } from "./chat.js";

/**
 * The phases a lobby moves through: LOBBY -> OPEN -> CLOSED -> OPEN ... -> LOBBY. A lobby document
 * keeps its phase and round in `gameState.phase` and `gameState.round`; they decide what a request
 * may do, and every state change goes through `transitionLobby` or `writeLobby`.
 */
export const PHASE = Object.freeze({
  LOBBY: "LOBBY",
  OPEN: "OPEN",
  CLOSED: "CLOSED"
});

/** A lobby holds at most this many players. */
export const MAX_PLAYERS = 10;

/** An answer is still taken this long after a round's deadline, for a request already on its way. */
export const GRACE_MS = 500;

/** How long the answer stays on screen before the next round opens on its own. */
export const INTERMISSION_MS = 10_000;

/**
 * The fields a round that opens at `now` starts from: it opened at `lastUpdate`, answers count
 * until `deadlineAt` (plus the grace) and the server closes the round at `closeAt`.
 * @param {Date} now
 * @param {number} timePerQuestion seconds
 */
export function openedRound(now, timePerQuestion) {
  const deadlineAt = new Date(now.getTime() + timePerQuestion * 1000);
  return {
    "gameState.lastUpdate": now,
    "gameState.deadlineAt": deadlineAt,
    "gameState.closeAt": new Date(deadlineAt.getTime() + GRACE_MS),
    "gameState.intermissionEnd": null
  };
}

/** @typedef {{ phase: string, round: number }} Position */

// The lobby list and the screens that predate the phase read these fields; they are written as
// values of the position.
/** @param {Position} position */
const screenFields = ({ phase, round }) => ({
  status: phase === PHASE.LOBBY ? "waiting" : "in-progress",
  "gameState.currentQuestion": round,
  "gameState.answerRevealed": phase === PHASE.CLOSED
});

const bumpVersion = {
  $set: { "gameState.v": { $add: [{ $ifNull: ["$gameState.v", 0] }, 1] } }
};

/**
 * Applies `update` to the lobby `filter` finds and returns the lobby after the write, or null when
 * no lobby matches. Every write bumps `gameState.v`, so a reader can tell which of two states of
 * one lobby is newer. `update` is an operator document or an aggregation pipeline.
 * @param {Record<string, unknown>} filter
 * @param {Record<string, any> | Record<string, any>[]} update
 */
export function writeLobby(filter, update) {
  const stamped = Array.isArray(update)
    ? [...update, bumpVersion]
    : { ...update, $inc: { ...update.$inc, "gameState.v": 1 } };
  return Lobby.findOneAndUpdate(filter, stamped, {
    returnDocument: "after",
    updatePipeline: true
  }).lean();
}

/**
 * Moves a lobby from one phase and round to another in one conditional write. It returns the lobby
 * after the move, or null when the lobby is no longer at `from`: the caller lost a race and writes
 * nothing. `from` may carry more filter terms (a host, the answer count) that the lobby must match.
 * @param {string} lobbyId
 * @param {Position & Record<string, unknown>} from
 * @param {Position} to
 * @param {Record<string, any> | Record<string, any>[]} [update] operators, or a pipeline, applied
 * together with the move
 */
export function transitionLobby(lobbyId, from, to, update = {}) {
  const { phase, round, ...where } = from;
  const position = {
    "gameState.phase": to.phase,
    "gameState.round": to.round,
    ...screenFields(to)
  };
  return writeLobby(
    { lobbyId, ...where, "gameState.phase": phase, "gameState.round": round },
    Array.isArray(update)
      ? [...update, { $set: position }]
      : { ...update, $set: { ...update.$set, ...position } }
  );
}

/** The powerups a player holds in one round: none used. */
export const freshPowerups = () => ({
  "Hint Boost": [],
  "Add Time": false,
  "Double Points": false
});

/** The state of a player who has just entered a lobby. */
export const newPlayerState = () => ({
  score: 0,
  correctScore: 0,
  streakBonus: 0,
  answerHistory: {},
  powerups: freshPowerups()
});

// An object with one entry per player still in the lobby, keyed like `players`.
/** @param {Record<string, unknown>} value the aggregation expression of one entry */
export const perPlayer = (value) => ({
  $arrayToObject: {
    $map: {
      input: { $objectToArray: "$players" },
      as: "member",
      in: { k: "$$member.k", v: value }
    }
  }
});

const playerNames = {
  $map: {
    input: { $objectToArray: "$players" },
    as: "member",
    in: "$$member.k"
  }
};

/**
 * The one rule of the stored last match: a result whose player is no longer in the lobby is marked
 * `left`. A stage for every write that takes a player out or stores the results, placed after it, so
 * it reads the players that write leaves. A mark is never taken off: coming back does not clear it.
 */
export const markLeftResults = {
  $set: {
    "gameState.lastMatch": {
      $cond: [
        { $ifNull: ["$gameState.lastMatch", false] },
        {
          $arrayToObject: {
            $map: {
              input: { $objectToArray: "$gameState.lastMatch" },
              as: "result",
              in: {
                k: "$$result.k",
                v: {
                  $cond: [
                    { $in: ["$$result.k", playerNames] },
                    "$$result.v",
                    { $mergeObjects: ["$$result.v", { left: true }] }
                  ]
                }
              }
            }
          }
        },
        // No match has ended here: a value would create the field.
        "$$REMOVE"
      ]
    }
  }
};

// The pipeline that returns a finished match to the waiting lobby: the questions, answers, scores
// and the match's own fields go, and each player still in the lobby starts again from a fresh state,
// not ready for another.
/** @param {Date} now */
export const resetMatch = (now) => [
  {
    $set: {
      "gameState.questionIds": [],
      "gameState.question": null,
      "gameState.questionCategories": [],
      "gameState.answers": {},
      "gameState.locked": {},
      "gameState.lastUpdate": now,
      "gameState.playerStates": perPlayer({
        ...newPlayerState(),
        ready: false
      }),
      players: perPlayer({ $mergeObjects: ["$$member.v", { ready: false }] }),
      lastActivity: now
    }
  },
  {
    $unset: [
      "gameState.team",
      "gameState.squads",
      "gameState.squadChat",
      "gameState.startedAt",
      "gameState.roster",
      "gameState.deadlineAt",
      "gameState.closeAt",
      "gameState.intermissionEnd",
      "gameState.readingMs",
      "gameState.promptDocs",
      "gameState.reveal"
    ]
  }
];

/** What players find in the chat of a lobby whose running match the migration ended. */
export const INTERRUPTED_MESSAGE = "This match was interrupted by an update.";

/**
 * Settles the lobbies stored before phases existed, at startup. A match that was running then was
 * driven by the previous build's clients and has no clock the server could take over, so it ends
 * without a payout: the lobby returns to waiting and its chat says why. A lobby that was waiting
 * gets its phase. Once none is left it matches nothing. Returns the number of matches ended and logs
 * one line when there were any.
 */
export async function migrateLegacyLobbies(now = new Date()) {
  const unphased = { "gameState.phase": { $exists: false } };
  const interrupted = systemLine(INTERRUPTED_MESSAGE, now);
  const { modifiedCount } = await Lobby.updateMany(
    { ...unphased, status: "in-progress" },
    [
      ...resetMatch(now),
      {
        $set: {
          ...screenFields({ phase: PHASE.LOBBY, round: 0 }),
          "gameState.phase": PHASE.LOBBY,
          "gameState.round": 0,
          "gameState.v": 0,
          chatMessages: boundedChatPipeline(interrupted)
        }
      }
    ],
    { updatePipeline: true }
  );
  await Lobby.updateMany(unphased, {
    $set: {
      "gameState.phase": PHASE.LOBBY,
      "gameState.round": 0,
      "gameState.v": 0
    }
  });
  if (modifiedCount) {
    console.info(
      `Ended ${modifiedCount} running match(es) stored before the server ran the rounds, without payout`
    );
  }
  return modifiedCount;
}
