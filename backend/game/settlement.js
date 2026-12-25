// @ts-check
import { isLives, livesPlacing, playedRounds } from "./lives.js";
import {
  addScoreCounters,
  answerCounters,
  matchResult
} from "./matchCounters.js";
import {
  coinsOwed,
  payout,
  stateOf,
  summarise,
  xpCounts
} from "./matchAmounts.js";
import {
  countedRounds,
  paysLeaderboardScore,
  rulesetOf,
  sourceOf
} from "./rulesets.js";
import { formatOf, modeOf, versusPlacing } from "./rules.js";
import { squadStandings } from "./squads.js";
import { played, playedRivals } from "./winRule.js";
/**
 * What one player of a finished match adds to the leaderboard and is shown as their result line.
 * @typedef {object} PlayerState
 * @property {number} [score]
 * @property {number} [coinScore] the Quick Draw points that pay coins
 * @property {Record<string, string>} [answerHistory]
 * @property {boolean} [absent] true once the player has left a running match
 * @property {number} [outRound] the question a Last Meme Standing player went out on, half a question less for a leaver during an open one
 * @property {boolean} [quit] true for a Last Meme Standing player who left while still in
 */
/**
 * The part of a stored lobby a finished match is settled from.
 * @typedef {object} FinishedLobby
 * @property {string} lobbyId
 * @property {string} gameType "<mode>-<format>", for example "versus-classic"
 * @property {boolean} [guest] a guest's match: it pays nobody
 * @property {{ numQuestions: number, difficulty?: number, community?: boolean, ruleset?: string, teams?: boolean, lives?: number }} gameSettings
 * @property {{
 *   startedAt?: Date,
 *   round?: number,
 *   roster?: string[],
 *   playerStates: Record<string, PlayerState>,
 *   questionCategories?: string[],
 *   team?: { teamScore?: number, teamAnswerHistory?: Record<string, unknown> },
 *   squads?: import("./squads.js").Squads
 * }} gameState
 */
/** @typedef {import("./matchCounters.js").MatchResult} MatchResult */
/**
 * What one player is owed for a match.
 * @typedef {object} Settlement
 * @property {string} username
 * @property {number} currency Coins credited.
 * @property {Record<string, number>} inc Leaderboard counters to add, by dotted path.
 * @property {Record<string, unknown>} entry The match history entry.
 * @property {string[]} rivals The opponents a win is counted against; empty when there is no win.
 * @property {MatchResult} result
 * @property {import("./matchAmounts.js").XpCounts | null} xp null when the match pays no XP
 */
/** @typedef {Record<string, { correct: number, score: number }>} Summary */
/** Where a match's players are credited with their balance, XP and badge. */
export {
  settleMatch,
  settlementKey,
  progressUpdate,
  grantXp
} from "./settleProfiles.js";
/** @param {number} rank */
const rankLabel = (rank) =>
  ({ 1: "1st", 2: "2nd", 3: "3rd" })[rank] ?? `${rank}th`;
/**
 * A prompt match feeds no leaderboard at all: history and coins only.
 * @param {string} ruleset
 * @param {Record<string, number>} inc
 */
const boardCounters = (ruleset, inc) =>
  sourceOf(ruleset) === "bank" ? inc : {};
/**
 * The players of the roster still in the game: one who left a running match keeps a state marked
 * absent.
 * @param {string[]} roster
 * @param {Record<string, PlayerState>} playerStates
 */
const stayersOf = (roster, playerStates) =>
  roster.filter(
    (u) => Object.hasOwn(playerStates, u) && playerStates[u].absent !== true
  );
/** Whether a team member earned the team's win themselves: they scored, and played the match.
 * @param {PlayerState} state
 * @param {number} rounds
 */
const earnedIt = (state, rounds) =>
  (state.score ?? 0) > 0 && played(state, rounds);
/**
 * Whether a player won, the opponents that win can be counted against, the word the history
 * shows and what else a teams match tells them. In teams the side decides, and a member who did
 * not score, or did not play the match, has no one to count a win against: a team carries its
 * members, and a counted win is not to be had that way.
 * @param {string} username
 * @param {{ lobby: FinishedLobby, roster: string[], rank: number, won: boolean,
 *   standing: import("./squads.js").Standing | undefined }} match
 */
function verdictOf(username, { lobby, roster, rank, won, standing }) {
  const { playerStates } = lobby.gameState;
  const rounds = countedRounds({
    gameSettings: lobby.gameSettings ?? { numQuestions: 0 },
    gameState: lobby.gameState
  });
  const isWin = standing ? standing.shown.teamWon : won;
  // Without teams a winner has scored already: the placing only takes players above 0.
  const counts =
    modeOf(lobby.gameType) === "versus" &&
    isWin &&
    (!standing || earnedIt(stateOf(playerStates, username), rounds));
  const opponents = standing
    ? standing.opponents.filter((name) => roster.includes(name))
    : roster;
  return {
    won: isWin,
    word: standing?.word ?? rankLabel(rank),
    shown: standing?.shown,
    rivals: playedRivals(counts, username, opponents, playerStates, rounds)
  };
}
/**
 * What one player is shown of the finished match, and what their history keeps of it.
 * @param {string} username
 * @param {{ lobby: FinishedLobby, now: Date, played: number, place?: number,
 *   summary: Summary, answerHistory: Record<string, string>, categoryStats: unknown,
 *   points: number, coins: number, verdict: ReturnType<typeof verdictOf> }} match
 */
function recordOf(username, match) {
  const { lobby, now, played, place, summary, answerHistory, points, coins } =
    match;
  const { won, word, shown: team } = match.verdict;
  const { gameType, gameSettings, gameState } = lobby;
  const mode = modeOf(gameType);
  const versus = mode === "versus";
  const { correct } = summary[username];
  return {
    result: {
      ...matchResult(answerHistory, played, { correct, points, coins, place }),
      ...team
    },
    entry: {
      type: gameType,
      ...team,
      state: versus ? word : mode,
      totalPlayed: played,
      correctNumber: correct,
      date: now,
      difficulty: gameSettings?.difficulty,
      categoryStats: match.categoryStats,
      answerHistory,
      playerScoreSummary: summary,
      color: versus ? (won ? "win" : "lose") : "solo",
      teamScore: gameState.team?.teamScore ?? 0,
      teamAnswerHistory: gameState.team?.teamAnswerHistory ?? {}
    }
  };
}
/**
 * Who placed where and who won: by points, or in Last Meme Standing by who stood longest.
 * @param {FinishedLobby} lobby
 * @param {string[]} roster
 * @param {Summary} summary
 * @returns {Record<string, { rank: number, won: boolean, place?: number }>}
 */
function placingOf(lobby, roster, summary) {
  const scores = Object.fromEntries(
    Object.entries(summary).map(([u, s]) => [u, s.score])
  );
  if (!isLives(lobby)) return versusPlacing(scores);
  const outRounds = Object.fromEntries(
    roster.map((u) => [u, stateOf(lobby.gameState.playerStates, u).outRound])
  );
  // The results screen places by score unless it is told the place.
  return Object.fromEntries(
    Object.entries(livesPlacing(outRounds, scores)).map(([name, placed]) => [
      name,
      { ...placed, place: placed.rank }
    ])
  );
}
/**
 * The amounts one match adds for each player of its roster. Pure, and a lobby stored before
 * rosters existed pays whoever it holds a state for.
 * @param {FinishedLobby} lobby
 * @param {Date} now
 * @returns {Settlement[]}
 */
export function computeSettlements(lobby, now) {
  const { gameType, gameSettings, gameState } = lobby;
  // A stored lobby without settings still settles; it only pays no XP.
  const settings = gameSettings ?? { numQuestions: 0 };
  const mode = modeOf(gameType),
    format = formatOf(gameType);
  const roster = gameState.roster ?? Object.keys(gameState.playerStates);
  const categories = gameState.questionCategories ?? [];
  const teamScore = gameState.team?.teamScore ?? 0;
  const community =
    format === "classic"
      ? categories.includes("Community")
      : Boolean(settings.community);
  const summary = summarise(roster, gameState.playerStates);
  const placing = placingOf(lobby, roster, summary);
  const versus = mode === "versus";
  const ruleset = rulesetOf(lobby),
    matchRounds = countedRounds({ gameSettings: settings, gameState });
  const ranked = paysLeaderboardScore(ruleset);
  // Only they share a co-op team score.
  const stayers = stayersOf(roster, gameState.playerStates);
  const standings =
    gameState.squads &&
    squadStandings(gameState.squads, gameState.playerStates);
  // A guest's match pays no XP.
  const xpFor = lobby.guest ? () => null : xpCounts;

  return roster.map((username) => {
    const state = stateOf(gameState.playerStates, username);
    const { answerHistory = {} } = state;
    const played = playedRounds(state, matchRounds);
    const { inc, shown, scopes } = answerCounters(
      { mode, format, community },
      categories,
      played,
      answerHistory
    );
    const { place } = placing[username];
    const earned = payout(
      mode,
      summary[username].score,
      stayers.includes(username)
        ? { score: teamScore, stayers: stayers.length }
        : null
    );
    const { points } = earned;
    const coins = lobby.guest ? 0 : coinsOwed(ruleset, state, earned.coins);
    const bucket = community ? "Community" : "overall";
    const standing = standings?.get(username);
    const match = { ...placing[username], lobby, roster, standing };
    const verdict = verdictOf(username, match);
    const { rivals } = verdict;
    const counters = { bucket, points, ranked, versus, won: rivals.length > 0 };
    addScoreCounters(inc, scopes, counters);
    const record = recordOf(username, {
      ...match,
      now,
      played,
      place,
      summary,
      answerHistory,
      categoryStats: shown,
      points,
      coins,
      verdict
    });
    // A prompt match feeds no leaderboard at all: history and coins only.
    return {
      username,
      currency: coins,
      inc: boardCounters(ruleset, inc),
      rivals,
      xp: xpFor(answerHistory, matchRounds),
      ...record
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
