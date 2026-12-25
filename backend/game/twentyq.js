// The rules of Meme 20 Questions, pure: what a round holds, what it shows and what it scores.
import mongoose from "mongoose";
import { answersMatch, withMissingRounds } from "./rules.js";
import { rulesetOf, sourceOf } from "./rulesets.js";

export const TWENTYQ_ROUND_SECONDS = 120;
/** The questions the whole lobby shares in one round. */
export const MAX_QUESTIONS = 20;
/** The guesses each player has in one round. */
export const MAX_GUESSES = 3;
/** The questions one player may ask at the least, however many the players are. */
export const MIN_SHARE = 3;
/** The answer a slot carries when a wrong guess, not a question, spent it. */
export const SPENT = "guess";

/**
 * The share of the pool one player may ask: 20 divided by the players, never fewer than 3, so no
 * account drains the pool alone and every lobby keeps a round that can be played.
 * @param {number} players the players of the lobby
 */
export const fairShare = (players) =>
  Math.max(MIN_SHARE, Math.floor(MAX_QUESTIONS / players));

// The judge says how probably a statement is true of the meme; players get one of three words.
const YES_FROM = 0.8;
const NO_UP_TO = 0.2;

export const playsMemes = (lobby) => sourceOf(rulesetOf(lobby)) === "memes";

export const roundSeconds = (lobby) =>
  playsMemes(lobby)
    ? TWENTYQ_ROUND_SECONDS
    : lobby.gameSettings.timePerQuestion;

/**
 * The round's question as the lobby stores it. Its id is made for the round: the meme's own would
 * let anyone who has seen one reveal know the meme at sight.
 */
export const memeQuestion = ({ name, aliases }) => ({
  _id: new mongoose.Types.ObjectId(),
  question: "?",
  correctOption: name,
  aliases
});

/** What a round that opens starts from: nothing asked, guessed or solved. */
export const freshRound = () => ({
  "gameState.twentyq": { asked: [], guesses: {}, solved: {} }
});

/**
 * Under what a question is stored and found again: compatibility forms, invisible format
 * characters, case, spacing and closing punctuation aside. Every other symbol stays, as it can turn
 * a question into its opposite.
 */
export const questionKey = (text) =>
  text
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[ ?.!]+$/, "")
    .trim();

export const verdictOf = (probability) => {
  if (probability >= YES_FROM) return "yes";
  return probability <= NO_UP_TO ? "no" : "can't tell";
};

export const isTheMeme = (text, { name, aliases }) =>
  [name, ...aliases].some((canonical) => answersMatch(text, canonical));

const mapValues = (object, change) =>
  Object.fromEntries(
    Object.entries(object).map(([key, value]) => [key, change(value)])
  );

/**
 * What every player may see of a round: the shared log, the questions left, the share one player
 * may ask and how many each has asked, how many guesses each player has made and who solved it.
 * The guessed texts join it only at the reveal, as a right one shown earlier could be copied.
 * @param {{ asked: { by: string, answer?: string }[], guesses: Record<string, string[]>,
 *   solved: Record<string, { left: number }> }} round
 * @param {boolean} revealed
 * @param {number} players the players of the lobby
 */
export const publicTwentyq = (
  { asked, guesses, solved },
  revealed,
  players
) => ({
  asked: asked.map(({ by, text, answer }) => ({ by, text, answer })),
  left: MAX_QUESTIONS - asked.length,
  share: fairShare(players),
  // The questions each player asked; a slot a wrong guess spent is not a question.
  askCounts: asked.reduce(
    (counts, { by, answer }) =>
      answer === SPENT ? counts : { ...counts, [by]: (counts[by] ?? 0) + 1 },
    {}
  ),
  guessCounts: mapValues(guesses, (texts) => texts.length),
  solved: mapValues(solved, ({ left }) => ({ left })),
  ...(revealed && { guesses })
});

/** The texts one player has guessed this round, for that player alone. */
export const guessesOf = ({ guesses }, username) =>
  Object.hasOwn(guesses, username) ? guesses[username] : [];

// A player's mark and points: solving counts, asking or guessing without solving is a wrong round.
function outcome({ asked, guesses, solved }, username) {
  if (Object.hasOwn(solved, username))
    return { mark: "correct", points: 100 + 5 * solved[username].left };
  const played =
    Object.hasOwn(guesses, username) || asked.some((q) => q.by === username);
  return { mark: played ? "wrong" : "missing", points: 0 };
}

/** The fields closing a round writes: each present player's score and mark. */
export function twentyqScores({ gameState, players }) {
  const { round, twentyq } = gameState;
  const states = { ...gameState.playerStates };
  for (const username of Object.keys(players)) {
    const state = states[username] ?? {};
    const history = withMissingRounds(
      state.answerHistory ?? {},
      round,
      "missing"
    );
    const { mark, points } = outcome(twentyq, username);
    history[round] = mark;
    states[username] = {
      ...state,
      score: (state.score ?? 0) + points,
      correctScore: points,
      streakBonus: 0,
      answerHistory: history
    };
  }
  return { "gameState.playerStates": states };
}
