// What a screen derives from a Last Meme Standing match. The server decides who is out and when the
// match ends; these only read what it sent.
import type { GameSetting, GameState, PlayerState } from "../../../types/lobby";

// Mirrors the server (`backend/game/lives.js`).
export const DEFAULT_LIVES = 3;
export const SUDDEN_DEATH_MAX = 5;

/** The lives each player starts with, or undefined in a lobby of another mode. */
export const maxLivesOf = ({ ruleset, lives }: GameSetting) =>
  ruleset === "lives" ? (lives ?? DEFAULT_LIVES) : undefined;

/** Whether the round is a sudden-death question; only a Last Meme Standing match goes past its questions. */
export const isSudden = (round: number, rounds: number) => round > rounds;

/** Whether the player is out of a Last Meme Standing match; nobody is in the other modes. */
export const isOut = (
  playerStates: Record<string, PlayerState>,
  username: string
) => playerStates[username]?.out === true;

/** Why a power-up cannot be used now, or undefined when it can. */
export const powerupRefusal = (name: string, out: boolean, sudden: boolean) => {
  if (out) return "You are out of this match.";
  if (sudden && name === "Double Points")
    return "Double Points is not available in sudden death.";
  return undefined;
};

export const roundLabel = (round: number, rounds: number, unit = "Question") =>
  isSudden(round, rounds)
    ? `Sudden death ${round - rounds} / ${SUDDEN_DEATH_MAX}`
    : `${unit} ${round} / ${rounds}`;

/** Whether the match goes back to the lobby after this round, as far as a screen can tell. */
export const isFinalRound = (
  { currentQuestion: round, playerStates }: GameState,
  rounds: number,
  maxLives: number | undefined
) => {
  if (maxLives === undefined) return round === rounds;
  const stillIn = Object.values(playerStates).filter((player) => !player.out);
  // shortcut: the label cannot know that the question bank ran out in sudden death, where the server
  // ends the match early; it then reads "Next Question" once, when the server sends a final flag.
  return stillIn.length <= 1 || round - rounds >= SUDDEN_DEATH_MAX;
};

/** A player's mark of a round; a sudden-death round's marks are kept apart. */
export const markOf = (player: PlayerState, round: number) =>
  player.suddenHistory?.[round] ?? player.answerHistory?.[round];
