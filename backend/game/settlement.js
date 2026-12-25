// @ts-check
import Profile from "../models/Profile.js";
import { isPathSafe } from "../utils/validate.js";
import { coinsFor, formatOf, modeOf, versusPlacing } from "./rules.js";

/**
 * @typedef {object} PlayerState
 * @property {number} [score]
 * @property {Record<string, string>} [answerHistory]
 * @property {boolean} [absent] true once the player has left a running match
 */
/**
 * The part of a stored lobby a finished match is settled from.
 * @typedef {object} FinishedLobby
 * @property {string} lobbyId
 * @property {string} gameType "<mode>-<format>", for example "versus-classic"
 * @property {boolean} [guest] a guest's match: it pays nobody
 * @property {{ numQuestions: number, difficulty?: number, community?: boolean }} gameSettings
 * @property {{
 *   startedAt?: Date,
 *   roster?: string[],
 *   playerStates: Record<string, PlayerState>,
 *   questionCategories?: string[],
 *   team?: { teamScore?: number, teamAnswerHistory?: Record<string, unknown> }
 * }} gameState
 */
/**
 * What one player is owed for a match.
 * @typedef {object} Settlement
 * @property {string} username
 * @property {number} currency Coins credited.
 * @property {Record<string, number>} inc Leaderboard counters to add, by dotted path.
 * @property {Record<string, unknown>} entry The match history entry.
 * @property {MatchResult} result
 */
/**
 * One player's line of the finished match, as the players are shown it.
 * @typedef {object} MatchResult
 * @property {number} score
 * @property {{ correct: number, played: number }} accuracy
 * @property {number} bestStreak The most questions answered right in a row.
 * @property {number} coins
 * @property {("right" | "wrong" | "none")[]} rounds One mark per question, in order.
 */
/** @typedef {Record<string, { correct: number, score: number }>} Summary */
/**
 * @typedef {object} Shape
 * @property {string} mode solo, coop or versus
 * @property {string} format classic or knowledge
 * @property {boolean} community whether the match is scored under the Community bucket
 */

// The newest keys are kept: a settlement is only ever repeated soon after it was first tried.
const SETTLED_KEYS_KEPT = 50;
const MATCH_HISTORY_KEPT = 10;

/** @typedef {{ username: string, currency: number, leaderboardStats: object | null, settledKeys: string[], matchHistory: object[] }} ProfileDoc */
// The schema is loose, so the collection is typed by the fields settlement reads and writes.
const profiles =
  /** @type {import("mongoose").mongo.Collection<ProfileDoc>} */ (
    /** @type {unknown} */ (Profile.collection)
  );

/**
 * Identifies one match of a lobby: a lobby plays many matches, each started once.
 * @param {string} lobbyId
 * @param {Date | undefined} startedAt
 */
export const settlementKey = (lobbyId, startedAt) =>
  `${lobbyId}:${new Date(/** @type {Date} */ (startedAt)).getTime()}`;

/** @param {number} rank */
const rankLabel = (rank) =>
  ({ 1: "1st", 2: "2nd", 3: "3rd" })[rank] ?? `${rank}th`;

/**
 * @param {Record<string, number>} counters
 * @param {string} path
 * @param {number} amount
 */
const add = (counters, path, amount) => {
  counters[path] = (counters[path] ?? 0) + amount;
};

/**
 * @param {Record<string, PlayerState>} playerStates
 * @param {string} username
 * @returns {PlayerState}
 */
const stateOf = (playerStates, username) =>
  Object.hasOwn(playerStates, username) ? playerStates[username] : {};

/**
 * Every roster player with correct answers and score; one the lobby no longer has a state for
 * scored nothing.
 * @param {string[]} roster
 * @param {Record<string, PlayerState>} playerStates
 * @returns {Summary}
 */
function summarise(roster, playerStates) {
  /** @type {Summary} */
  const summary = Object.create(null);
  for (const username of roster) {
    const { score = 0, answerHistory = {} } = stateOf(playerStates, username);
    const correct = Object.values(answerHistory).filter(
      (v) => v === "correct"
    ).length;
    summary[username] = { correct, score };
  }
  return summary;
}

const MARKS = { correct: "right", wrong: "wrong" };

/**
 * @param {Record<string, string>} answerHistory
 * @param {number} played
 * @param {{ correct: number, points: number, coins: number }} earned
 * @returns {MatchResult}
 */
function matchResult(answerHistory, played, { correct, points, coins }) {
  const rounds = Array.from(
    { length: played },
    (_, i) =>
      /** @type {MatchResult["rounds"][number]} */ (
        MARKS[/** @type {keyof typeof MARKS} */ (answerHistory[i + 1])] ??
          "none"
      )
  );
  let run = 0;
  const bestStreak = Math.max(
    0,
    ...rounds.map((mark) => (run = mark === "right" ? run + 1 : 0))
  );
  return {
    score: points,
    accuracy: { correct, played },
    bestStreak,
    coins,
    rounds
  };
}

// The buckets a question feeds: its own category and the overall bucket (classic), the overall
// bucket alone (knowledge). A community question feeds Community alone.
/**
 * @param {Shape} shape
 * @param {string | undefined} category
 */
function bucketsFor({ format, community }, category) {
  if (format === "knowledge") return [community ? "Community" : "overall"];
  return category === "Community" ? ["Community"] : [category, "overall"];
}

/**
 * Answer counters per bucket, for the player's mode and for all modes, plus the per-category
 * tally the match history shows.
 * @param {Shape} shape
 * @param {string[]} categories
 * @param {number} numQuestions
 * @param {Record<string, string>} answerHistory
 */
function answerCounters(shape, categories, numQuestions, answerHistory) {
  /** @type {Record<string, number>} */
  const inc = Object.create(null);
  /** @type {Record<string, { correct: number, total: number }>} */
  const shown = Object.create(null);
  const scopes = [
    `leaderboardStats.${shape.format}.${shape.mode}`,
    `leaderboardStats.${shape.format}.overall`
  ];
  for (let i = 0; i < numQuestions; i++) {
    const category = categories[i];
    const correct = answerHistory[i + 1] === "correct" ? 1 : 0;
    const label =
      shape.format === "classic"
        ? category
        : shape.community
          ? "Community"
          : "Overall";
    // The history stores the label as a field name, which cannot hold a NUL byte.
    if (!String(label).includes("\u0000")) {
      const entry = (shown[label] ??= { correct: 0, total: 0 });
      entry.total += 1;
      entry.correct += correct;
    }
    // A category that cannot be a field name has no bucket of its own; it still counts toward the overall one.
    for (const bucket of bucketsFor(shape, category).filter(isPathSafe)) {
      for (const scope of scopes) {
        add(inc, `${scope}.${bucket}.total`, 1);
        add(inc, `${scope}.${bucket}.correct`, correct);
      }
    }
  }
  return { inc, shown, scopes };
}

/**
 * Coins credited and leaderboard points earned: a co-op team score is shared equally by the
 * players still in the game, and a player who left earns nothing from it.
 * @param {string} mode
 * @param {number} score
 * @param {number | null} teamShare null for a player who left
 */
const payout = (mode, score, teamShare) => {
  if (mode !== "coop") return { coins: coinsFor(score), points: score };
  if (teamShare === null) return { coins: 0, points: 0 };
  return { coins: coinsFor(teamShare), points: Math.round(teamShare) };
};

/**
 * The score, matches and wins a player adds under the bucket the match is scored in.
 * @param {Record<string, number>} inc
 * @param {string[]} scopes
 * @param {{ bucket: string, points: number, versus: boolean, won: boolean }} result
 */
function addScoreCounters(inc, scopes, { bucket, points, versus, won }) {
  for (const scope of scopes) {
    inc[`${scope}.${bucket}.score`] = points;
    inc[`${scope}.${bucket}.totalMatches`] = versus ? 1 : 0;
    inc[`${scope}.${bucket}.wonMatches`] = versus && won ? 1 : 0;
  }
}

/**
 * The amounts one match adds for each player of its roster. Pure: the same lobby always yields
 * the same amounts. A lobby stored before rosters existed pays whoever it holds a state for.
 * @param {FinishedLobby} lobby
 * @param {Date} now
 * @returns {Settlement[]}
 */
export function computeSettlements(lobby, now) {
  const { gameType, gameSettings, gameState } = lobby;
  const mode = modeOf(gameType);
  const format = formatOf(gameType);
  const roster = gameState.roster ?? Object.keys(gameState.playerStates);
  const categories = gameState.questionCategories ?? [];
  const teamScore = gameState.team?.teamScore ?? 0;
  const community =
    format === "classic"
      ? categories.includes("Community")
      : Boolean(gameSettings.community);
  const summary = summarise(roster, gameState.playerStates);
  const placing = versusPlacing(
    Object.fromEntries(Object.entries(summary).map(([u, s]) => [u, s.score]))
  );
  const versus = mode === "versus";
  // A player who left a running match keeps a state marked absent: they get no team share.
  const stayers = roster.filter(
    (u) =>
      Object.hasOwn(gameState.playerStates, u) &&
      gameState.playerStates[u].absent !== true
  );

  return roster.map((username) => {
    const { answerHistory = {} } = stateOf(gameState.playerStates, username);
    const { inc, shown, scopes } = answerCounters(
      { mode, format, community },
      categories,
      gameSettings.numQuestions,
      answerHistory
    );
    const { rank, won } = placing[username];
    const earned = payout(
      mode,
      summary[username].score,
      stayers.includes(username) ? teamScore / stayers.length : null
    );
    const { points } = earned;
    const coins = lobby.guest ? 0 : earned.coins;
    const bucket = community ? "Community" : "overall";
    addScoreCounters(inc, scopes, { bucket, points, versus, won });
    return {
      username,
      currency: coins,
      inc,
      result: matchResult(answerHistory, gameSettings.numQuestions, {
        correct: summary[username].correct,
        points,
        coins
      }),
      entry: {
        type: gameType,
        state: versus ? rankLabel(rank) : mode,
        totalPlayed: gameSettings.numQuestions,
        correctNumber: summary[username].correct,
        date: now,
        difficulty: gameSettings.difficulty,
        categoryStats: shown,
        answerHistory,
        playerScoreSummary: summary,
        color: versus ? (won ? "win" : "lose") : "solo",
        teamScore,
        teamAnswerHistory: gameState.team?.teamAnswerHistory ?? {}
      }
    };
  });
}

/**
 * What each player of the roster did in a finished match, by username. Pure, like the amounts.
 * @param {FinishedLobby} lobby
 * @param {Date} now
 */
export const matchResults = (lobby, now) =>
  Object.fromEntries(
    computeSettlements(lobby, now).map(({ username, result }) => [
      username,
      result
    ])
  );

/**
 * The only writer of the match counters, per mode and for all modes. Credits one player in one
 * conditional update; null for a player already settled under `key`, or with no profile.
 * @param {string} key
 * @param {Settlement} settlement
 */
async function recordMatch(key, { username, currency, inc, entry }) {
  // Counters can only be added to an object, and a profile from before stats existed has none.
  await profiles.updateOne(
    { username, leaderboardStats: null },
    { $set: { leaderboardStats: {} } }
  );
  return profiles.findOneAndUpdate(
    { username, settledKeys: { $ne: key } },
    {
      $inc: { currency, ...inc },
      $push: {
        settledKeys: { $each: [key], $slice: -SETTLED_KEYS_KEPT },
        matchHistory: { $each: [entry], $slice: -MATCH_HISTORY_KEPT }
      }
    },
    { returnDocument: "after", projection: { currency: 1 } }
  );
}

/**
 * Credits every player of the roster for a finished match and returns who was credited with the
 * balance afterwards. A player already settled for this match is left alone, so running it again
 * after a failure pays only those still owed.
 * @param {FinishedLobby} lobby
 * @param {Date} now
 * @returns {Promise<{ username: string, currency: number }[]>}
 */
export async function settleMatch(lobby, now) {
  // A guest has no profile to credit.
  if (lobby.guest) return [];
  const key = settlementKey(lobby.lobbyId, lobby.gameState.startedAt);
  const credited = [];
  for (const settlement of computeSettlements(lobby, now)) {
    const profile = await recordMatch(key, settlement);
    if (profile)
      credited.push({
        username: settlement.username,
        currency: profile.currency
      });
  }
  return credited;
}
