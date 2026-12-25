import { answerKey } from "./answerText.js";
import { isNearAnswer } from "./nearMiss.js";
import { quickDrawRound } from "./quickDraw.js";
import { rulesetOf } from "./rulesets.js";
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

// Whether each typed answer of the round is wrong but nearly right; one the judge accepted is not
// wrong. It is stored on the answer, so the next round's opening clears it.
function nearMarks({ gameType, gameState }, accepted) {
  if (formatOf(gameType) !== "knowledge") return {};
  const { question, answers = {} } = gameState;
  return Object.fromEntries(
    Object.entries(answers).map(([name, { option }]) => [
      `gameState.answers.${name}.near`,
      isNearAnswer(option, question) && !accepted?.has(answerKey(option))
    ])
  );
}

/**
 * The fields scoring the open round writes: every player's score and marks, the team's in co-op
 * and each typed answer's near mark. `now` is the moment the round counts as answered at (a co-op
 * team is scored once). `accepted` holds the `answerKey`s the judge took as right.
 */
export function roundScores(lobby, now, accepted) {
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
    now,
    accepted
  };
  const answers = gameState.answers ?? {};
  const states = { ...gameState.playerStates };

  if (!isCoop(lobby)) {
    const scored = scoreRound(players, answers, gameState.question, round);
    const quick =
      rulesetOf(lobby) === "quickdraw"
        ? quickDrawRound(players, answers, gameState.question, {
            ...round,
            windowMs: gameState.readingMs ?? 0
          })
        : {};
    for (const name of Object.keys(players)) {
      states[name] = { ...players[name], ...scored[name], ...quick[name] };
    }
    return {
      "gameState.playerStates": states,
      ...nearMarks(lobby, accepted)
    };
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
  return {
    "gameState.playerStates": states,
    "gameState.team": team,
    ...nearMarks(lobby, accepted)
  };
}
