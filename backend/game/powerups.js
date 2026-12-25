import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { POWERUP_FIELDS } from "../utils/validate.js";
import { arm } from "./clock.js";
import { OUT_MESSAGE, isOut, isSudden } from "./lives.js";
import { isCoop } from "./roundScores.js";
import { formatOf } from "./rules.js";
import { refusesPowerup } from "./rulesets.js";
import { shuffle } from "./shuffle.js";
import { GRACE_MS, PHASE, writeLobby } from "./transition.js";

/** Add Time gives this much more time to answer. */
export const ADD_TIME_MS = 5000;

const HINT = "Hint Boost";
const ADD_TIME = "Add Time";

const statePath = (username) => `gameState.playerStates.${username}`;
const markPath = (username, name) => `${statePath(username)}.powerups.${name}`;
const extraPath = (username) => `${statePath(username)}.extraMs`;

/**
 * The moment a player's answers stop being taken: the deadline, any extra time from the player's
 * own Add Time (the whole team's moves the deadline itself) and the grace. An aggregation
 * expression, so a filter can test it in the same write that stores an answer.
 * @param {string} username
 */
export const answerCutoff = (username) => ({
  $add: [
    "$gameState.deadlineAt",
    { $ifNull: [`$${extraPath(username)}`, 0] },
    GRACE_MS
  ]
});

const isUsed = (state, name) => {
  const mark = state?.powerups?.[name];
  return name === HINT ? mark?.length > 0 : mark === true;
};

// Hint Boost is the player's own; the others change the round for the whole team in co-op, so one
// teammate's use is the team's use.
const sharedByTeam = (lobby, name) => isCoop(lobby) && name !== HINT;

// Two of the four classic options that are wrong, or the first two characters of a typed answer.
function hintFor(lobby) {
  const { correctOption } = lobby.gameState.question;
  if (formatOf(lobby.gameType) !== "classic") return correctOption.slice(0, 2);
  return shuffle([1, 2, 3, 4].filter((o) => o !== correctOption)).slice(0, 2);
}

// Matches only the open round the request was read from, a player whose own time is not up and
// who has not used this power-up (nor, where the team shares it, a teammate).
function useFilter(lobby, username, name, now) {
  const mark = markPath(username, name);
  return {
    lobbyId: lobby.lobbyId,
    "gameState.phase": PHASE.OPEN,
    "gameState.round": lobby.gameState.round,
    [`players.${username}`]: { $exists: true },
    $expr: { $gt: [answerCutoff(username), now] },
    // A hint is a list of options or a typed answer's first letters: unused is an empty list or none.
    ...(name === HINT
      ? { [mark]: { $in: [[], null] } }
      : { [mark]: { $ne: true } }),
    ...(sharedByTeam(lobby, name) && {
      $nor: Object.keys(lobby.players).map((member) => ({
        [markPath(member, name)]: true
      }))
    })
  };
}

// What the power-up does to the round. Add Time is a pipeline so it adds to the stored clock, never
// to a copy read earlier: the team's moves the deadline and the close, a player's own sets that
// player's extra time and raises the close to the player's new cutoff.
function effectOf(lobby, username, name, hint, now) {
  const mark = markPath(username, name);
  if (name === HINT) return { $set: { [mark]: hint, lastActivity: now } };
  if (name !== ADD_TIME) return { $set: { [mark]: true, lastActivity: now } };
  const later = (field) => ({ $add: [`$gameState.${field}`, ADD_TIME_MS] });
  return [
    {
      $set: {
        [mark]: true,
        lastActivity: now,
        ...(isCoop(lobby)
          ? {
              "gameState.deadlineAt": later("deadlineAt"),
              "gameState.closeAt": later("closeAt")
            }
          : {
              [extraPath(username)]: ADD_TIME_MS,
              "gameState.closeAt": {
                $add: ["$gameState.deadlineAt", ADD_TIME_MS, GRACE_MS]
              }
            })
      }
    }
  ];
}

// Why a use that matched nothing was refused, from the lobby as it is now.
async function refusal(lobby, username, name) {
  const current = await Lobby.collection.findOne({ lobbyId: lobby.lobbyId });
  const { phase, round, playerStates = {} } = current?.gameState ?? {};
  if (phase !== PHASE.OPEN || round !== lobby.gameState.round) {
    return "That round is over.";
  }
  if (isUsed(playerStates[username], name)) {
    return "Powerup already used this round.";
  }
  const members = Object.keys(lobby.players);
  if (
    sharedByTeam(lobby, name) &&
    members.some((member) => isUsed(playerStates[member], name))
  ) {
    return "One of your teammates already used this powerup.";
  }
  return "Time is up.";
}

const stockField = (name) => `powerups.${POWERUP_FIELDS.get(name)}`;

// Takes one from the player's stock, only if there is one.
const debit = (username, name) =>
  Profile.findOneAndUpdate(
    { username, [stockField(name)]: { $gte: 1 } },
    { $inc: { [stockField(name)]: -1 } },
    { new: true }
  );

const refund = (username, name) =>
  Profile.updateOne({ username }, { $inc: { [stockField(name)]: 1 } });

// After a write that threw, which may still have reached the database (a lost acknowledgement), gives
// the stock back only if the lobby shows no effect: the player never keeps both the effect and the
// item. When the lobby cannot be read to tell, nothing is given back.
// shortcut: a round that moved on since clears the marks, so that case reads as no effect and is
// kept charged; the stock is lost, never doubled.
async function refundUnlessApplied(lobby, username, name) {
  try {
    const current = await Lobby.collection.findOne(
      { lobbyId: lobby.lobbyId },
      {
        projection: {
          _id: 0,
          "gameState.round": 1,
          [markPath(username, name)]: 1
        }
      }
    );
    const { round, playerStates } = current?.gameState ?? {};
    if (round !== lobby.gameState.round) return;
    if (!isUsed(playerStates?.[username], name)) await refund(username, name);
  } catch (error) {
    // Enough to reconcile the stock by hand: the item may be gone with no effect.
    console.error(
      "Could not tell whether a power-up was applied (user %s, power-up %s, lobby %s)",
      username,
      name,
      lobby.lobbyId,
      error
    );
  }
}

// Why the rules never let this player use this power-up in this lobby, or null.
function refusedUse(lobby, username, name) {
  if (isOut(lobby, username)) return OUT_MESSAGE;
  // A sudden-death question scores nothing, so there is nothing to double.
  if (name === "Double Points" && isSudden(lobby)) {
    return "Double Points cannot be used in sudden death.";
  }
  return refusesPowerup(lobby, name)
    ? `${name} cannot be used in this scoring mode.`
    : null;
}

/**
 * Uses a power-up, charged once and only when its effect applies: one conditional debit takes it
 * from the stock, then one conditional write on the lobby marks it used and applies it; a write
 * that matches nothing gives the stock back, and one that throws gives it back only if the lobby
 * shows no effect. No effect is ever live without its payment.
 * `lobby` is the lobby as read, in an open round. Returns `{ status, body }`, and on success also
 * the lobby after the effect (`lobby`), so the caller can tell the players.
 * @param {Record<string, any>} lobby
 * @param {string} username
 * @param {string} name
 */
export async function usePowerup(lobby, username, name) {
  // Before the debit: a refused power-up is never charged.
  const refused = refusedUse(lobby, username, name);
  if (refused) return { status: 409, body: { message: refused } };

  const now = new Date();
  const hint = name === HINT ? hintFor(lobby) : [];

  // shortcut: a crash between the debit and the lobby write loses that one stock, until a ledger
  // of pending uses is worth its cost.
  const profile = await debit(username, name);
  if (!profile) {
    return { status: 400, body: { message: "Not enough powerups." } };
  }

  let applied;
  try {
    applied = await writeLobby(
      useFilter(lobby, username, name, now),
      effectOf(lobby, username, name, hint, now)
    );
  } catch (error) {
    await refundUnlessApplied(lobby, username, name);
    throw error;
  }
  if (!applied) {
    await refund(username, name);
    return {
      status: 409,
      body: { message: await refusal(lobby, username, name) }
    };
  }

  arm(applied);
  return {
    status: 200,
    lobby: applied,
    body: {
      hintBoost: hint,
      powerups: profile.powerups,
      message: `${name} used successfully.`
    }
  };
}
