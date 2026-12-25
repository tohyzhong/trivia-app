import Lobby from "../models/Lobby.js";
import { closeRound, MAX_ATTEMPTS, openNext } from "./clock.js";
import { isOut } from "./lives.js";
import { PHASE } from "./transition.js";

// True when every player still in the lobby passes `check`. A player who left is gone from
// `players` (only marked absent in `playerStates`), so never counts, and one who is out of the
// match is not waited for.
const everyPresent = (lobby, check) => {
  const names = Object.keys(lobby.players).filter((n) => !isOut(lobby, n));
  return names.length > 0 && names.every(check);
};

// The move that ends the open round when every player present has locked in, or the intermission
// when every player present is ready, without waiting for the clock; null when neither holds.
function earlyMove(lobby) {
  const { phase, locked, playerStates } = lobby.gameState;
  if (
    phase === PHASE.OPEN &&
    everyPresent(lobby, (n) => locked?.[n] === true)
  ) {
    return closeRound;
  }
  if (
    phase === PHASE.CLOSED &&
    everyPresent(lobby, (n) => playerStates?.[n]?.ready === true)
  ) {
    return openNext;
  }
  return null;
}

/** Whether `lobby` is ready for an early move. */
export const canFinishEarly = (lobby) => earlyMove(lobby) !== null;

/**
 * Makes the early move when `lobby` allows one. `lobby` is the document the latest change
 * produced: the move is conditional on it, so an unlock or an answer that landed since makes the
 * move lose. A move that lost to an unrelated write (a power-up) reads the lobby again and is
 * tried again while it still applies. Returns the lobby after the move, or null when nothing
 * moved: the lobby does not allow one (see canFinishEarly) or another request moved it first, and
 * that request tells the players.
 */
export async function finishEarly(lobby, now = new Date()) {
  const { phase, round } = lobby.gameState;
  let current = lobby;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const move = earlyMove(current);
    if (!move) return null;
    const moved = await move(current, now);
    if (moved) return moved;
    current = await Lobby.collection.findOne({ lobbyId: lobby.lobbyId });
    if (current?.gameState.phase !== phase || current.gameState.round !== round)
      return null;
  }
  return null;
}

/** Makes the early move; one that fails is logged and never fails the caller's request. */
export async function tryFinishEarly(lobby) {
  try {
    return await finishEarly(lobby);
  } catch (error) {
    console.error("Early move failed", error);
    return null;
  }
}
