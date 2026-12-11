// @ts-check

/** @typedef {Record<string, unknown>} Doc */
/** @typedef {{ option?: number | string, at?: Date }} StoredAnswer */
/**
 * The part of a stored lobby the game state is built from.
 * @typedef {object} GameLobby
 * @property {string} gameType
 * @property {{
 *   currentQuestion?: number,
 *   answerSeq?: number,
 *   answerRevealed?: boolean,
 *   question?: Doc | null,
 *   playerStates?: Record<string, Doc>,
 *   answers?: Record<string, StoredAnswer>
 * } & Doc} gameState
 */
/**
 * @typedef {object} OwnSelection
 * @property {number | undefined} round
 * @property {number | string | null} option
 * @property {Date | null} at
 * @property {number | null} seq the answers stored so far this round: the commit order of picks
 * @property {boolean} locked
 */

// Only the keys listed here ever leave the server, so a field added to the stored game state
// stays private until it is added to a list on purpose.
const GAME_KEYS = [
  "currentQuestion",
  "answerRevealed",
  "lastUpdate",
  "countdownStarted",
  "countdownStartTime",
  "team"
];
const PLAYER_KEYS = [
  "score",
  "correctScore",
  "streakBonus",
  "answerHistory",
  "submitted",
  "ready"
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
 * The game state every player in the lobby may see. Before the round is revealed it holds no
 * answer key, explanation or pick; the revealed round adds the key and each player's pick.
 * @param {GameLobby} lobby
 * @returns {Doc}
 */
export function publicGameState({ gameType, gameState }) {
  const revealed = gameState.answerRevealed === true;
  const kind =
    QUESTION_KEYS[gameType.includes("classic") ? "classic" : "knowledge"];
  const questionKeys = revealed ? [...kind.open, ...kind.revealed] : kind.open;
  const playerKeys = revealed
    ? [...PLAYER_KEYS, "selectedOption"]
    : PLAYER_KEYS;

  return {
    ...pick(gameState, GAME_KEYS),
    question: gameState.question
      ? pick(gameState.question, questionKeys)
      : null,
    playerStates: Object.fromEntries(
      Object.entries(gameState.playerStates ?? {}).map(([name, state]) => [
        name,
        pick(state, playerKeys)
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
    seq: gameState.answerSeq ?? null,
    locked: false // no lock-in action exists yet
  };
}
