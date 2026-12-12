/**
 * What a request to advance a lobby gets when it must not move the round, as { status, body }, or
 * null when it may.
 *
 * Players whose timers end together all advance the same round, so a request that names a round
 * the lobby already left (or a match that already ended) has nothing left to do and is answered as
 * done. A request that names no round, or the round that is open, is refused while the lobby is
 * between matches or the round may not end yet.
 */
export function advanceRefusal(lobby, round, now) {
  const { status, gameState, gameSettings } = lobby;

  if (
    Number.isInteger(round) &&
    (status !== "in-progress" || round !== gameState.currentQuestion)
  ) {
    return {
      status: 200,
      body: {
        message: "The round already advanced.",
        status,
        currentQuestion: gameState.currentQuestion
      }
    };
  }

  // A lobby between matches has no round to advance, and finishing one would settle a match that was never played.
  if (status !== "in-progress") {
    return {
      status: 409,
      body: { message: "The lobby is not in a match." }
    };
  }

  const timePassed = (now - new Date(gameState.lastUpdate).getTime()) / 1000;
  if (timePassed <= gameSettings.timePerQuestion && !gameState.answerRevealed) {
    return {
      status: 409,
      body: {
        message: "Not allowed to advance lobby while question is ongoing"
      }
    };
  }

  return null;
}
