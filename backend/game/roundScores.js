import { answerKey } from "./answerText.js";
import { afterRound, isSudden, stillIn, suddenScores } from "./lives.js";
import { crowdRound } from "./crowd.js";
import { isNearAnswer } from "./nearMiss.js";
import { quickDrawRound } from "./quickDraw.js";
import { rulesetOf, sourceOf } from "./rulesets.js";
import { playsMemes, twentyqScores } from "./twentyq.js";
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

// A prompt round scores by the tiers the match started with, and reveals the answers given. It
// marks no near miss: a prompt has no single answer to be near.
function promptScores(lobby) {
  const { gameState, players } = lobby;
  const { playerStates, round: number } = gameState;
  const scored = crowdRound(
    Object.fromEntries(
      Object.keys(players).map((name) => [name, playerStates[name] ?? {}])
    ),
    gameState.answers ?? {},
    gameState.promptDocs[number - 1],
    { ruleset: rulesetOf(lobby), number }
  );
  const states = { ...playerStates };
  for (const [name, fields] of Object.entries(scored.players)) {
    states[name] = { ...states[name], ...fields };
  }
  return {
    "gameState.playerStates": states,
    "gameState.reveal": scored.reveal
  };
}
/**
 * The fields scoring the open round writes: every player's score and marks, the team's in co-op
 * and each typed answer's near mark. `now` is the moment the round counts as answered at (a co-op
 * team is scored once). `accepted` holds the `answerKey`s the judge took as right.
 */
export function roundScores(lobby, now, accepted) {
  if (isSudden(lobby)) {
    return {
      "gameState.playerStates": suddenScores(lobby),
      ...nearMarks(lobby, accepted)
    };
  }
  if (sourceOf(rulesetOf(lobby)) === "prompts") return promptScores(lobby);
  if (playsMemes(lobby)) return twentyqScores(lobby);
  return roundScoresOf(lobby, now, accepted);
}
/**
 * The bank rounds' fields: every player's own score and marks, the team's in co-op and each typed
 * answer's near mark.
 */
function roundScoresOf(lobby, now, accepted) {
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
    const scoring = stillIn(players);
    const scored = scoreRound(scoring, answers, gameState.question, round);
    const quick =
      rulesetOf(lobby) === "quickdraw"
        ? quickDrawRound(players, answers, gameState.question, {
            ...round,
            windowMs: gameState.readingMs ?? 0
          })
        : {};
    for (const name of Object.keys(scoring)) {
      states[name] = { ...players[name], ...scored[name], ...quick[name] };
    }
    return {
      "gameState.playerStates": afterRound(lobby, states),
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
