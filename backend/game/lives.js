// @ts-check

import { formatOf, markOf } from "./rules.js";
import { STORED_AS_LIVES, rulesetOf } from "./rulesets.js";

/**
 * The rules of Last Meme Standing, pure: who loses a life, who is out, when the match is over and
 * who placed where. The state and the marks come from the round that was just scored.
 */

/** @typedef {{ lives?: number, out?: boolean, outRound?: number, quit?: boolean,
 *   answerHistory?: Record<string, string> }} LifeState */

/** The lives a player starts with where the host set none. */
export const DEFAULT_LIVES = 3;

/** @param {{ gameSettings?: import("./rulesets.js").Settings }} lobby */
export const isLives = (lobby) => rulesetOf(lobby) === "lives";

/**
 * The fields that give each player of the roster their lives as a match opens; none in the other
 * rules.
 * @param {{ gameSettings: import("./rulesets.js").Settings }} lobby
 * @param {string[]} roster
 */
export const openingLives = (lobby, roster) =>
  isLives(lobby)
    ? Object.fromEntries(
        roster.map((name) => [
          `gameState.playerStates.${name}.lives`,
          lobby.gameSettings.lives ?? DEFAULT_LIVES
        ])
      )
    : {};

/**
 * The players after a regular round. When somebody still in answered correctly, everyone else still
 * in loses a life, and a player with none left is out; when nobody was right, nobody loses one.
 * @template {LifeState} S
 * @param {Record<string, S>} states
 * @param {Record<string, string | undefined>} marks each player's mark of the round
 * @param {number} lives what a player who stores none starts with
 * @returns {Record<string, S>}
 */
export function applyLives(states, marks, lives) {
  const someoneRight = Object.keys(states).some(
    (name) => !states[name].out && marks[name] === "correct"
  );
  return Object.fromEntries(
    Object.entries(states).map(([name, state]) => {
      if (state.out) return [name, state];
      const lost = someoneRight && marks[name] !== "correct" ? 1 : 0;
      const left = (state.lives ?? lives) - lost;
      return [
        name,
        { ...state, lives: left, ...(left === 0 && { out: true }) }
      ];
    })
  );
}

/**
 * The players who are not out; in the other rules nobody is, so that is everyone.
 * @template {LifeState} S
 * @param {Record<string, S>} states
 * @returns {Record<string, S>}
 */
export const stillIn = (states) =>
  Object.fromEntries(Object.entries(states).filter(([, state]) => !state.out));

/**
 * What leaving a running match adds to a player's stored state, as an aggregation expression: in
 * Last Meme Standing a player who was still in is out and has quit. A leaver during an open question
 * went out half a question before it: below a player put out when it closes, above one put out
 * earlier. A player who leaves after it closed went out on it.
 * @param {string} statePath the player's state
 */
export const outOnLeave = (statePath) => ({
  $cond: [
    { $and: [STORED_AS_LIVES, { $ne: [`$${statePath}.out`, true] }] },
    {
      out: true,
      quit: true,
      // The phase name of game/transition.js, which this pure module does not import.
      outRound: {
        $cond: [
          { $eq: ["$gameState.phase", "OPEN"] },
          { $subtract: ["$gameState.round", 0.5] },
          "$gameState.round"
        ]
      }
    },
    {}
  ]
});

/** What an answer or a power-up of a player who is out is told. */
export const OUT_MESSAGE = "You are out of this match.";

/**
 * @param {{ gameState: { playerStates?: Record<string, LifeState> } }} lobby
 * @param {string} name a player of the lobby
 */
export const isOut = ({ gameState }, name) =>
  gameState.playerStates?.[name]?.out === true;

/**
 * The players once a regular round is scored: in Last Meme Standing the lives it took, with the
 * question each player it put out went out on.
 * @param {{ gameSettings: import("./rulesets.js").Settings, gameState: { round: number } }} lobby
 * @param {Record<string, LifeState>} states the scored states
 */
export function afterRound(lobby, states) {
  if (!isLives(lobby)) return states;
  const { round } = lobby.gameState;
  const marks = Object.fromEntries(
    Object.entries(states).map(([name, s]) => [name, s.answerHistory?.[round]])
  );
  const lives = lobby.gameSettings.lives ?? DEFAULT_LIVES;
  return Object.fromEntries(
    Object.entries(applyLives(states, marks, lives)).map(([name, state]) => [
      name,
      state.out && !states[name].out ? { ...state, outRound: round } : state
    ])
  );
}

/** The sudden-death questions a match asks at most; those still in then share first place. */
export const SUDDEN_DEATH_MAX = 5;

/**
 * Who a sudden-death question puts out: everyone who was not right, when somebody was.
 * @param {Record<string, string | undefined>} marks of the players still in
 * @returns {string[]}
 */
export function suddenOutcome(marks) {
  const names = Object.keys(marks);
  const missed = names.filter((name) => marks[name] !== "correct");
  return missed.length < names.length ? missed : [];
}

/**
 * Whether the open round is a sudden-death question: they are numbered after the regular ones.
 * @param {{ gameSettings: import("./rulesets.js").Settings & { numQuestions: number },
 *   gameState: { round: number } }} lobby
 */
export const isSudden = (lobby) =>
  isLives(lobby) && lobby.gameState.round > lobby.gameSettings.numQuestions;

/**
 * The players once a sudden-death question is scored. It pays no points and is not a counted
 * round, so its marks are kept apart from the answer history.
 * @param {{ gameType: string, gameState: { round: number, question: object,
 *   answers?: Record<string, { option?: number | string }>,
 *   playerStates: Record<string, LifeState & { suddenHistory?: object }> } }} lobby
 */
export function suddenScores({ gameType, gameState }) {
  const { round, question, answers = {}, playerStates } = gameState;
  const format = formatOf(gameType);
  const marks = Object.fromEntries(
    Object.keys(stillIn(playerStates)).map((name) => {
      const answer = Object.hasOwn(answers, name) ? answers[name] : undefined;
      return [name, markOf(format, answer?.option, question)];
    })
  );
  const out = suddenOutcome(marks);
  return Object.fromEntries(
    Object.entries(playerStates).map(([name, state]) => {
      if (!Object.hasOwn(marks, name)) return [name, state];
      const suddenHistory = { ...state.suddenHistory, [round]: marks[name] };
      const gone = out.includes(name) && { out: true, outRound: round };
      return [name, { ...state, suddenHistory, ...gone }];
    })
  );
}

/**
 * What comes after the round that just closed: another regular question, a sudden-death one, or
 * the end of the match.
 * @param {{ gameSettings: { numQuestions: number },
 *   gameState: { round: number, playerStates: Record<string, LifeState> } }} lobby
 * @returns {"play" | "sudden" | "end"}
 */
export function matchState({ gameSettings, gameState }) {
  const left = Object.keys(stillIn(gameState.playerStates)).length;
  const asked = gameState.round - gameSettings.numQuestions;
  if (left <= 1 || asked >= SUDDEN_DEATH_MAX) return "end";
  return asked < 0 ? "play" : "sudden";
}

/**
 * What comes after the closed round, in every rule: all but Last Meme Standing play their questions
 * and end.
 * @param {Parameters<typeof matchState>[0] & { gameSettings: import("./rulesets.js").Settings }} lobby
 */
export const nextStep = (lobby) => {
  if (isLives(lobby)) return matchState(lobby);
  return lobby.gameState.round < lobby.gameSettings.numQuestions
    ? "play"
    : "end";
};

/**
 * The counted rounds a player took part in: none after the one the rules put them out on, but all
 * of them for a player who quit, as in Points. Nobody goes out in the other rules, so there it is
 * all of them.
 * @param {LifeState} state
 * @param {number} counted
 */
export const playedRounds = ({ outRound = Infinity, quit }, counted) =>
  quit ? counted : Math.min(outRound, counted);

/**
 * Who placed where: those still in first and level with each other, then by the question they went
 * out on (later is better), then by points; equals share the place. Only those still in have won,
 * and as in Points a player with no score never wins, so two accounts that answer nothing right
 * cannot collect wins.
 * @param {Record<string, number | undefined>} outRounds each player's, undefined while still in
 * @param {Record<string, number>} scores
 * @returns {Record<string, { rank: number, won: boolean }>}
 */
export function livesPlacing(outRounds, scores) {
  const players = Object.entries(outRounds).map(([name, outRound]) => ({
    name,
    round: outRound ?? Infinity,
    score: outRound === undefined ? 0 : scores[name]
  }));
  return Object.fromEntries(
    players.map(({ name, round, score }) => {
      const ahead = players.filter(
        (other) =>
          other.round > round || (other.round === round && other.score > score)
      );
      const won = round === Infinity && scores[name] > 0;
      return [name, { rank: ahead.length + 1, won }];
    })
  );
}
