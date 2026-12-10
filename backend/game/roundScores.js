import { formatOf, modeOf, scoreRound, scoreTeamRound } from "./rules.js";

export const isCoop = ({ gameType }) => modeOf(gameType) === "coop";

// The moment a co-op team counts as answered at: the time of its last answer once every player
// present has answered (so locking in later never lowers the speed score), else `now`.
function teamTime({ players }, answers, now) {
  const names = Object.keys(players);
  if (names.length === 0 || !names.every((n) => Object.hasOwn(answers, n))) {
    return now;
  }
  const last = Math.max(...names.map((n) => new Date(answers[n].at).getTime()));
  return new Date(Math.min(last, now.getTime()));
}

/**
 * The fields scoring the open round writes: every player's score and marks, and the team's in
 * co-op. `now` is the moment the round counts as answered at (a co-op team is scored once).
 */
export function roundScores(lobby, now) {
  const { gameState, gameSettings } = lobby;
  const format = formatOf(lobby.gameType);
  const players = Object.fromEntries(
    Object.keys(lobby.players).map((name) => [
      name,
      gameState.playerStates[name] ?? {}
    ])
  );
  // Elapsed time is `at - openedAt`: extra time never counts as a speed bonus.
  const round = {
    format,
    number: gameState.round,
    openedAt: gameState.lastUpdate,
    limitMs: gameSettings.timePerQuestion * 1000,
    now
  };
  const answers = gameState.answers ?? {};
  const states = { ...gameState.playerStates };

  if (!isCoop(lobby)) {
    const scored = scoreRound(players, answers, gameState.question, round);
    for (const name of Object.keys(players)) {
      states[name] = { ...players[name], ...scored[name] };
    }
    return { "gameState.playerStates": states };
  }
  const { players: marks, team } = scoreTeamRound(
    players,
    answers,
    gameState.question,
    { ...round, now: teamTime(lobby, answers, now) },
    gameState.team ?? {}
  );
  for (const name of Object.keys(players)) {
    states[name] = { ...players[name], ...marks[name] };
  }
  return { "gameState.playerStates": states, "gameState.team": team };
}
