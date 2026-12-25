// @ts-check

/**
 * The rules of a round: which answers are right, what an answer is worth, how a co-op team's
 * votes become one answer, and who placed where. Pure functions of their arguments, with no
 * database and no clock, so the same rules can be ported and tested by hand calculation.
 */

import { answerKey, answersMatch } from "./answerText.js";

export { answerKey, answersMatch, normalizeAnswer } from "./answerText.js";

/** @typedef {"classic" | "knowledge"} Format */
/** @typedef {number | string} Option A classic option number or a typed knowledge answer. */
/** @typedef {{ option?: Option, at?: Date | number }} StoredAnswer */
/**
 * @typedef {object} PlayerState
 * @property {number} [score]
 * @property {Record<string, string>} [answerHistory]
 * @property {Record<string, unknown>} [powerups]
 * @property {number} [extraMs] the player's own extra time from Add Time
 */
/**
 * What a round is scored against: the question's format and number, when it opened, its time
 * limit, and the moment it is scored (a co-op team is scored once, at that moment).
 * @typedef {object} Round
 * @property {Format} format
 * @property {number} number
 * @property {Date | number} openedAt
 * @property {number} limitMs
 * @property {Date | number} [now]
 * @property {Set<string>} [accepted] `answerKey`s of typed answers the judge took as right
 */
/** @typedef {{ correctOption?: Option | null, aliases?: string[] }} Question */
/** @typedef {{ teamScore?: number, teamAnswerHistory?: Record<string, unknown[]> }} Team */

/** An answer inside this many seconds earns the full points. */
export const FAST_ANSWER_SECONDS = 3;
export const MAX_ANSWER_POINTS = 100;
export const MIN_ANSWER_POINTS = 40;
/** How steeply the points fall from the full points to the minimum over the time limit. */
export const SPEED_DECAY = 0.8;
export const STREAK_POINTS = 10;
/** How many earlier correct rounds in a row count toward the streak bonus. */
export const STREAK_ROUNDS = 5;
export const POINTS_PER_COIN = 100;

/**
 * A lobby's `gameType` is "<mode>-<format>", for example "versus-classic".
 * @param {string} gameType
 * @returns {"solo" | "coop" | "versus"}
 */
export const modeOf = (gameType) =>
  /** @type {"solo" | "coop" | "versus"} */ (gameType.split("-")[0]);

/** @param {string} gameType */
export const formatOf = (gameType) =>
  /** @type {Format} */ (gameType.split("-")[1]);

/** Matches every lobby that is not a solo game, for a Mongo filter on `gameType`. */
export const NOT_SOLO = { $not: /^solo-/ };

/**
 * Whether an option is an answer at all: a positive option number or a non-blank typed answer.
 * @param {unknown} option
 * @returns {option is Option}
 */
export const isAnswer = (option) =>
  (typeof option === "number" && Number.isInteger(option) && option > 0) ||
  (typeof option === "string" && option.trim() !== "");

/**
 * The answers of a round's players, in roster order: those who answered, each by their own final
 * answer. A name the answers do not hold (or only the object prototype does) has none.
 * @param {string[]} roster every player of the round
 * @param {Record<string, { option?: unknown }>} answers by username
 * @returns {Option[]}
 */
export const answersOf = (roster, answers) =>
  roster
    .map((name) => (Object.hasOwn(answers, name) ? answers[name].option : null))
    .filter(isAnswer);

/**
 * Whether a typed answer is the canonical one itself, or one of its accepted spellings.
 * @param {unknown} typed
 * @param {unknown} canonical
 * @param {string[]} aliases
 */
const isAccepted = (typed, canonical, aliases) =>
  answersMatch(typed, canonical) ||
  aliases.some((alias) => answersMatch(typed, alias));

/** @param {Question | null | undefined} question - aliases a stored question may hold in any shape */
const aliasesOf = (question) =>
  Array.isArray(question?.aliases) ? question.aliases : [];

/**
 * @param {Format} format
 * @param {unknown} selected
 * @param {Question | null | undefined} question
 */
export const isCorrect = (format, selected, question) =>
  format === "classic"
    ? isAnswer(selected) && selected === question?.correctOption
    : isAccepted(selected, question?.correctOption, aliasesOf(question));

/**
 * Points for a correct answer given after `elapsedMs` of a round of `limitMs`: full points in
 * the first seconds, falling exponentially to a minimum at the time limit, and staying at the
 * minimum after it (the server refuses an answer later than the limit plus its grace).
 * @param {number} elapsedMs
 * @param {number} limitMs
 * @param {boolean} [doubled] the Double Points power-up
 */
export function speedScore(elapsedMs, limitMs, doubled = false) {
  const elapsed = elapsedMs / 1000;
  const limit = limitMs / 1000;
  if (!Number.isFinite(elapsed)) return 0;
  const slow = Math.max(limit - FAST_ANSWER_SECONDS, 1);
  const points =
    elapsed <= FAST_ANSWER_SECONDS
      ? MAX_ANSWER_POINTS
      : Math.max(
          MIN_ANSWER_POINTS,
          Math.round(
            MAX_ANSWER_POINTS *
              Math.exp((-SPEED_DECAY * (elapsed - FAST_ANSWER_SECONDS)) / slow)
          )
        );
  return doubled ? 2 * points : points;
}

/** @param {number} points */
export const coinsFor = (points) => Math.floor(points / POINTS_PER_COIN);

/**
 * The time an answer is scored on: how long after the round opened it was given. With extra time
 * from Add Time it is never more than the base limit, so the extra time is not a speed bonus.
 * @param {Date | number | undefined} answeredAt
 * @param {Round} round
 * @param {boolean} hasExtraTime
 */
export const scoredElapsedMs = (answeredAt, round, hasExtraTime) => {
  const elapsed = Number(answeredAt) - Number(round.openedAt);
  return hasExtraTime ? Math.min(elapsed, round.limitMs) : elapsed;
};

/**
 * Bonus for the correct rounds in a row just before `round`: STREAK_POINTS each, up to
 * STREAK_ROUNDS rounds.
 * @param {(number: number) => boolean} wasCorrect
 * @param {number} round
 */
function streakBonus(wasCorrect, round) {
  let streak = 0;
  for (let i = round - 1; i >= Math.max(1, round - STREAK_ROUNDS); i--) {
    if (!wasCorrect(i)) break;
    streak++;
  }
  return streak * STREAK_POINTS;
}

/**
 * The history with every earlier round the player has no entry for marked missing.
 * @template T
 * @param {Record<string, T>} history
 * @param {number} round
 * @param {T} missing
 */
export function withMissingRounds(history, round, missing) {
  const filled = { ...history };
  for (let i = round - 1; i >= 1; i--) filled[i] ??= missing;
  return filled;
}

/**
 * @param {Record<string, StoredAnswer>} answers
 * @param {string} username
 */
const answerOf = (answers, username) =>
  Object.hasOwn(answers, username) ? answers[username] : undefined;

/** @param {PlayerState} state */
const hasDoublePoints = (state) => state.powerups?.["Double Points"] === true;

/**
 * Whether a typed answer is one the judge took as right: its key is in the round's accepted set.
 * @param {unknown} option
 * @param {Set<string>} [accepted]
 */
const isJudged = (option, accepted) =>
  typeof option === "string" && accepted?.has(answerKey(option)) === true;

/**
 * How a player's round is marked: no answer, a wrong one or a right one.
 * @param {Format} format
 * @param {unknown} option
 * @param {Question} question
 * @param {Set<string>} [accepted]
 */
export const markOf = (format, option, question, accepted) =>
  !isAnswer(option)
    ? "missing"
    : isCorrect(format, option, question) || isJudged(option, accepted)
      ? "correct"
      : "wrong";

/**
 * Scores a solo or versus round: every player scored on their own answer and its time (the
 * player's final confirmed answer, so changing an answer costs speed points).
 * @param {Record<string, PlayerState>} players the players of the round, by username
 * @param {Record<string, StoredAnswer>} answers the open round's answers, by username
 * @param {Question} question
 * @param {Round} round
 * @returns {Record<string, { score: number, correctScore: number, streakBonus: number, answerHistory: Record<string, string> }>}
 */
export function scoreRound(players, answers, question, round) {
  const scored = Object.create(null);
  for (const username of Object.keys(players)) {
    const state = players[username];
    const { option, at } = answerOf(answers, username) ?? {};
    const history = withMissingRounds(
      state.answerHistory ?? {},
      round.number,
      "missing"
    );
    let correctScore = 0;
    let bonus = 0;
    history[round.number] = markOf(
      round.format,
      option,
      question,
      round.accepted
    );
    if (history[round.number] === "correct") {
      correctScore = speedScore(
        scoredElapsedMs(at, round, (state.extraMs ?? 0) > 0),
        round.limitMs,
        hasDoublePoints(state)
      );
      if (correctScore > 0) {
        bonus = streakBonus((i) => history[i] === "correct", round.number);
      }
    }
    scored[username] = {
      score: (state.score ?? 0) + correctScore + bonus,
      correctScore,
      streakBonus: bonus,
      answerHistory: history
    };
  }
  return scored;
}

/**
 * The team's answer: the most voted answer, and when answers tie for most votes the team is
 * right if the right answer is among them. A player who did not answer is not in `votes`; typed
 * votes for the answer or an accepted spelling of it are one group.
 * @param {{ username: string, option: unknown }[]} votes
 * @param {Option | null | undefined} correct the right answer
 * @param {Set<string>} [accepted] `answerKey`s of typed answers the judge took as right
 * @param {string[]} [aliases] other accepted spellings of a typed answer
 * @returns {{ correct: boolean, maxVotes: number, votes: Record<string, string[]> }}
 */
export function teamResult(votes, correct, accepted, aliases = []) {
  /** @type {Map<string, { option: Option, names: string[] }>} */
  const groups = new Map();
  for (const { username, option } of votes) {
    if (!isAnswer(option)) continue;
    const key =
      typeof option === "number"
        ? `#${option}`
        : isAccepted(option, correct, aliases)
          ? "=correct"
          : answerKey(option);
    const group = groups.get(key) ?? { option, names: [] };
    group.names.push(username);
    groups.set(key, group);
  }
  const counts = [...groups.values()].map((g) => g.names.length);
  const maxVotes = Math.max(0, ...counts);
  const leaders = [...groups.values()].filter(
    (g) => g.names.length === maxVotes
  );
  return {
    maxVotes,
    votes: Object.fromEntries(
      [...groups.values()].map((g) => [String(g.option), g.names])
    ),
    // With no votes there are no groups, so no leader.
    correct: leaders.some((g) =>
      typeof g.option === "number"
        ? g.option === correct
        : isAccepted(g.option, correct, aliases) || isJudged(g.option, accepted)
    )
  };
}

/**
 * Each player's own mark for a co-op round; teammates earn no points of their own.
 * @param {Record<string, PlayerState>} players
 * @param {Record<string, StoredAnswer>} answers
 * @param {Question} question
 * @param {Round} round
 */
function markTeammates(players, answers, question, round) {
  const marked = Object.create(null);
  for (const username of Object.keys(players)) {
    const history = withMissingRounds(
      players[username].answerHistory ?? {},
      round.number,
      "missing"
    );
    const { option } = answerOf(answers, username) ?? {};
    history[round.number] = markOf(
      round.format,
      option,
      question,
      round.accepted
    );
    marked[username] = {
      correctScore: 0,
      streakBonus: 0,
      answerHistory: history
    };
  }
  return marked;
}

/**
 * Scores a co-op round: the team is scored once on its answer, at `round.now`; players keep
 * their own right, wrong or missing mark and earn no points of their own. Any teammate's Double
 * Points doubles the team's points.
 * @param {Record<string, PlayerState>} players
 * @param {Record<string, StoredAnswer>} answers
 * @param {Question} question
 * @param {Round} round
 * @param {Team} team the team before this round
 */
export function scoreTeamRound(players, answers, question, round, team) {
  const names = Object.keys(players);
  const { correct, maxVotes, votes } = teamResult(
    names.map((username) => ({
      username,
      option: answerOf(answers, username)?.option
    })),
    question.correctOption,
    round.accepted,
    Array.isArray(question.aliases) ? question.aliases : []
  );
  const history = withMissingRounds(
    team.teamAnswerHistory ?? {},
    round.number,
    ["missing"]
  );
  history[round.number] = correct
    ? ["correct", votes]
    : maxVotes === 0
      ? ["missing"]
      : ["wrong", votes];
  const teamCorrectScore = correct
    ? speedScore(
        // A team's Add Time moves the shared deadline the round is scored up to.
        scoredElapsedMs(round.now, round, true),
        round.limitMs,
        names.some((username) => hasDoublePoints(players[username]))
      )
    : 0;
  const teamStreakBonus = teamCorrectScore
    ? streakBonus((i) => history[i][0] === "correct", round.number)
    : 0;
  return {
    players: markTeammates(players, answers, question, round),
    team: {
      teamAnswerHistory: history,
      teamScore: (team.teamScore ?? 0) + teamCorrectScore + teamStreakBonus,
      teamCorrectScore,
      teamStreakBonus
    }
  };
}

/**
 * Where each player placed in a versus match: competition ranking (a player ranks one above
 * the number of players with a higher score) and a win for the top half of the field. A player
 * who scored nothing never wins, so a tie at zero credits no one. Settlement decides which of
 * these wins the leaderboard counts.
 * @param {Record<string, number>} scores
 * @returns {Record<string, { rank: number, won: boolean }>}
 */
export function versusPlacing(scores) {
  const all = Object.values(scores);
  return Object.fromEntries(
    Object.entries(scores).map(([username, score]) => {
      const rank = 1 + all.filter((other) => other > score).length;
      return [username, { rank, won: score > 0 && rank <= all.length / 2 }];
    })
  );
}
