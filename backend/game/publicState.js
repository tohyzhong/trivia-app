// @ts-check

import { formatOf } from "./rules.js";
import { guessesOf, publicTwentyq } from "./twentyq.js";

/** @typedef {Record<string, unknown>} Doc */
/** @typedef {{ option?: number | string, at?: Date, near?: boolean }} StoredAnswer */
/**
 * The part of a stored lobby the game state is built from.
 * @typedef {object} GameLobby
 * @property {string} gameType
 * @property {Record<string, Doc>} [players] the lobby's live roster, as the routes keep it
 * @property {{
 *   v?: number,
 *   currentQuestion?: number,
 *   answerRevealed?: boolean,
 *   question?: Doc | null,
 *   playerStates?: Record<string, Doc>,
 *   answers?: Record<string, StoredAnswer>,
 *   locked?: Record<string, boolean>
 * } & Doc} gameState
 */
/**
 * @typedef {object} OwnSelection
 * @property {number | undefined} round
 * @property {number | string | null} option
 * @property {Date | null} at
 * @property {number | null} seq the lobby write counter after this pick: the commit order of picks
 * @property {boolean} locked
 * @property {string[]} [guesses] in Meme 20 Questions, the player's own guesses of the round
 */

// Only the keys listed here ever leave the server, so a field added to the stored game state
// stays private until it is added to a list on purpose.
const GAME_KEYS = [
  "v",
  "currentQuestion",
  "answerRevealed",
  "lastUpdate",
  "deadlineAt",
  "closeAt",
  "intermissionEnd",
  "readingMs",
  "suddenDeath",
  "reveal",
  "team",
  "squads"
];
const PLAYER_KEYS = [
  "score",
  "correctScore",
  "streakBonus",
  "answerHistory",
  "ready",
  "absent",
  "extraMs",
  "lives",
  "out",
  "suddenHistory"
];
const RESULT_KEYS = [
  "score",
  "accuracy",
  "bestStreak",
  "coins",
  "place",
  "rounds",
  "left",
  "team",
  "teamAverage",
  "teamWon",
  "xp"
];
const QUESTION_KEYS = {
  classic: {
    open: ["_id", "question", "options", "category", "difficulty"],
    revealed: ["correctOption", "explanation"]
  },
  knowledge: {
    open: ["_id", "question", "difficulty"],
    revealed: ["correctOption", "createdBy"]
  }
};

/**
 * Copies the listed keys that `source` has and leaves every other key behind.
 * @param {Doc} source
 * @param {readonly string[]} keys
 * @returns {Doc}
 */
const pick = (source, keys) =>
  Object.fromEntries(
    keys.filter((key) => key in source).map((key) => [key, source[key]])
  );

/**
 * What a player answered, as the revealed round shows it. A player who did not answer has the
 * `unanswered` pick and nothing else.
 * @param {StoredAnswer | undefined} answer
 * @param {unknown} openedAt
 * @param {number | string} unanswered
 */
const revealedAnswer = (answer, openedAt, unanswered) => ({
  selectedOption: answer?.option ?? unanswered,
  ...(answer && { answerTimeMs: Number(answer.at) - Number(openedAt) }),
  ...(answer?.near !== undefined && { near: answer.near })
});

/**
 * The game state every player in the lobby may see. Before the round is revealed it holds no
 * answer key, explanation or pick, only whether each player has answered; the revealed round adds
 * the key and, for each player, the pick (the first option, or an empty answer, for a player who
 * did not answer), the milliseconds from the round's opening to the answer and, for a typed
 * answer, whether it was wrong but nearly right. Who has locked an answer in stays private: only
 * how many have, and each player's own flag in `ownSelection`. A lobby waiting after a match also
 * holds that match's results, by player, in `lastMatch`.
 * @param {GameLobby} lobby
 * @returns {Doc}
 */
export function publicGameState({ gameType, players, gameState }) {
  const revealed = gameState.answerRevealed === true;
  const classic = formatOf(gameType) === "classic";
  const kind = QUESTION_KEYS[classic ? "classic" : "knowledge"];
  const questionKeys = revealed ? [...kind.open, ...kind.revealed] : kind.open;
  const answers = gameState.answers ?? {};
  /**
   * @param {string} name
   * @param {Doc} state
   */
  const playerState = (name, state) => ({
    ...pick(state, PLAYER_KEYS),
    submitted: Object.hasOwn(answers, name),
    ...(revealed &&
      revealedAnswer(
        Object.hasOwn(answers, name) ? answers[name] : undefined,
        gameState.lastUpdate,
        classic ? 0 : ""
      ))
  });

  const playerStates = gameState.playerStates ?? {};
  const lockedCount = Object.entries(gameState.locked ?? {}).filter(
    ([name, locked]) => locked === true && playerStates[name]?.absent !== true
  ).length;

  const lastMatch = /** @type {Record<string, Doc> | undefined} */ (
    gameState.lastMatch
  );

  return {
    ...pick(gameState, GAME_KEYS),
    ...(lastMatch && {
      lastMatch: Object.fromEntries(
        Object.entries(lastMatch).map(([name, result]) => [
          name,
          pick(result, RESULT_KEYS)
        ])
      )
    }),
    lockedCount,
    ...(gameState.twentyq
      ? {
          twentyq: publicTwentyq(
            /** @type {Parameters<typeof publicTwentyq>[0]} */ (
              gameState.twentyq
            ),
            revealed,
            // The live roster, as the routes count it: a player who left mid-match holds no share.
            Object.keys(players ?? {}).length
          )
        }
      : {}),
    question: gameState.question
      ? pick(gameState.question, questionKeys)
      : null,
    playerStates: Object.fromEntries(
      Object.entries(playerStates).map(([name, state]) => [
        name,
        playerState(name, state)
      ])
    )
  };
}

/**
 * What one player picked in the open round. Only that player receives it, in an HTTP response
 * and as an `ownSelection` event to their `user:<username>` room.
 * @param {GameLobby} lobby
 * @param {string} user
 * @returns {OwnSelection}
 */
export function ownSelection({ gameState }, user) {
  const answers = gameState.answers ?? {};
  const answer = Object.hasOwn(answers, user) ? answers[user] : undefined;
  return {
    round: gameState.currentQuestion,
    option: answer?.option ?? null,
    at: answer?.at ?? null,
    locked: gameState.locked?.[user] === true,
    // The lobby's write counter in the document this was read from: of two confirmations the
    // higher one is the newer, which the answer time cannot tell for a lock and an unlock.
    seq: gameState.v ?? null,
    ...(gameState.twentyq
      ? {
          guesses: guessesOf(
            /** @type {Parameters<typeof guessesOf>[0]} */ (gameState.twentyq),
            user
          )
        }
      : {})
  };
}
