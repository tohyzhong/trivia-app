// @ts-check
// The profile side of settling a match: the one writer of the match counters, the daily win cap,
// the XP grant with its level rewards, and the idempotent credit. The amounts come from
// settlement.js; this module only stores them and reports what the store made of them.
import Profile from "../models/Profile.js";
import { computeSettlements } from "./settlement.js";
import { balanceOf } from "./wallet.js";
import {
  emptyProgress,
  applyXp,
  ImpossibleFigures,
  isPossibleMatch,
  matchXp,
  standingOf,
  utcDay
} from "./progression.js";

/** @typedef {import("./settlement.js").FinishedLobby} FinishedLobby */
/** @typedef {import("./settlement.js").Settlement} Settlement */

/** @typedef {{ username: string, currency: number, leaderboardStats: object | null, settledKeys: string[], matchHistory: object[], dailyWins?: { day: string, against: Record<string, number> }, progress?: import("./progression.js").Progress, cosmetics?: { owned?: string[], equipped?: object } }} ProfileDoc */
// The schema is loose, so the collection is typed by the fields settlement reads and writes.
const profiles =
  /** @type {import("mongoose").mongo.Collection<ProfileDoc>} */ (
    /** @type {unknown} */ (Profile.collection)
  );

// The newest keys are kept: a settlement is only ever repeated soon after it was first tried.
const SETTLED_KEYS_KEPT = 50;
const MATCH_HISTORY_KEPT = 10;
const CREDITED_FIELDS = {
  coins: 1,
  currency: 1,
  progress: 1,
  "cosmetics.equipped": 1
};
// Times a write is worked out again after another result of the account got in first.
const WRITE_ATTEMPTS = 10;
// A versus win is counted only against an opponent who played, and at most this many times a day
// (UTC) against the same one, so that a second account cannot be used to collect wins. Coins,
// points, match history and the number of matches do not depend on it.
const DAILY_WINS_PER_OPPONENT = 3;

/**
 * Identifies one match of a lobby: a lobby plays many matches, each started once.
 * @param {string} lobbyId
 * @param {Date | undefined} startedAt
 */
export const settlementKey = (lobbyId, startedAt) =>
  `${lobbyId}:${new Date(/** @type {Date} */ (startedAt)).getTime()}`;

/**
 * The one update that records a result under its key.
 * @param {string} key
 * @param {ReturnType<typeof progressUpdate> | null} grant
 * @param {{ coins?: number, inc?: Record<string, number>, push?: object }} extra
 */
function resultUpdate(key, grant, { coins = 0, inc = {}, push = {} }) {
  const settledKeys = { $each: [key], $slice: -SETTLED_KEYS_KEPT };
  const update = {
    $inc: { "coins.earned": coins, ...inc },
    $push: { settledKeys, ...push }
  };
  if (!grant) return update;
  return {
    ...update,
    $inc: { ...update.$inc, "coins.earned": coins + grant.coins },
    $set: { progress: grant.progress },
    $addToSet: { "cosmetics.owned": { $each: grant.unlocks } }
  };
}

/**
 * What a match adds to an account's stored progress. Pure. A match that pays no XP leaves the
 * day and its question count as they are.
 * @param {Partial<import("./progression.js").Progress> | undefined} stored
 * @param {import("./matchAmounts.js").XpCounts} counts
 * @param {Date} now
 */
export function progressUpdate(stored, counts, now) {
  const before = { ...emptyProgress(), ...stored };
  const day = utcDay(now);
  const questionsToday = before.day === day ? before.questionsToday : 0;
  const xpGained = matchXp({
    ...counts,
    questionsToday,
    prestige: before.prestige
  });
  const { state, rewards } = applyXp(before, xpGained);
  return {
    progress: {
      ...state,
      ...(xpGained > 0 && {
        day,
        questionsToday: questionsToday + counts.total
      }),
      v: (before.v ?? 0) + 1
    },
    coins: rewards.coins,
    unlocks: rewards.unlocks,
    xpGained,
    levelUps: Array.from(
      { length: state.level - before.level },
      (_, i) => before.level + i + 1
    )
  };
}

/**
 * Writes one account's share of a result once: the XP with its level rewards, and whatever else
 * the result adds. The write applies only to the progress it was worked out from, so results of
 * one account that end together all count. Null for a key already settled, or with no profile.
 * Undefined when the write was refused by `condition` (a win whose daily cap is spent): the
 * caller writes the settlement again without the win.
 * @param {string} username
 * @param {string} key
 * @param {import("./matchAmounts.js").XpCounts | null} xp
 * @param {Date} now
 * @param {{ coins?: number, inc?: Record<string, number>, push?: object,
 *   condition?: { 'dailyWins.day': string, $or: Record<string, unknown>[] } }} [extra]
 */
async function writeOnce(username, key, xp, now, extra = {}) {
  const unsettled = { username, settledKeys: { $ne: key } };
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    const read = await profiles.findOne(unsettled, {
      projection: { progress: 1, dailyWins: 1 }
    });
    if (!read) return null;
    const written = await attemptWrite(unsettled, read, {
      key,
      xp,
      now,
      extra
    });
    if (written) return written;
  }
  // The key stays unrecorded, so the next run of the settlement pays.
  throw new Error(`The progress of ${username} changed on every attempt.`);
}

/**
 * One conditional write of a result: the XP grant applies only to the progress it was worked out
 * from. Null when the profile is gone; `{ capped }` when the write was refused by a win's daily
 * cap, which the caller writes again without the win.
 * @param {{ username: string, settledKeys: object }} unsettled
 * @param {ProfileDoc} read
 * @param {{ key: string, xp: import("./matchAmounts.js").XpCounts | null, now: Date,
 *   extra: { coins?: number, inc?: Record<string, number>, push?: object,
 *   condition?: { 'dailyWins.day': string, $or: Record<string, unknown>[] } } }} write
 */
async function attemptWrite(unsettled, read, { key, xp, now, extra }) {
  const grant = xp ? progressUpdate(read.progress, xp, now) : null;
  // null also matches a profile that stores no progress yet
  const asRead = grant && { "progress.v": read.progress?.v ?? null };
  const outcome = await profiles.findOneAndUpdate(
    { ...unsettled, ...asRead, ...extra.condition },
    resultUpdate(key, grant, extra),
    { returnDocument: "after", projection: CREDITED_FIELDS }
  );
  if (outcome) return { profile: outcome, grant };
  if (extra.condition && winCapped(read, extra.condition))
    return { capped: true };
  return null;
}

/**
 * Writes the settlement once with no condition and no win counts.
 * @param {Settlement} settlement
 * @param {string} key
 * @param {Date} now
 */
const writePlain = (settlement, key, now) =>
  writeOnce(settlement.username, key, settlement.xp, now, {
    coins: settlement.currency,
    inc: settlement.inc,
    push: {
      matchHistory: { $each: [settlement.entry], $slice: -MATCH_HISTORY_KEPT }
    }
  });

/**
 * Whether the read profile cannot take the win the condition was guarding: its counts already
 * spent the cap, or a later day has begun (a settlement of the day before arrived late).
 * @param {ProfileDoc} read
 * @param {{ "dailyWins.day": string, $or: Record<string, unknown>[] }} condition
 */
function winCapped(read, condition) {
  const day = condition["dailyWins.day"];
  if (read.dailyWins?.day !== day) return true;
  const against = read.dailyWins?.against ?? {};
  return condition.$or.some((or) => {
    const path = /** @type {string} */ (Object.keys(or)[0]);
    return (
      (against[path.slice("dailyWins.against.".length)] ?? 0) >=
      DAILY_WINS_PER_OPPONENT
    );
  });
}

/**
 * The leaderboard increments that count a win against each rival.
 * @param {string[]} counts
 */
const winCounts = (counts) => Object.fromEntries(counts.map((c) => [c, 1]));

/** @param {Record<string, number>} inc */
const withoutWin = (inc) =>
  Object.fromEntries(
    Object.entries(inc).map(([path, n]) => [
      path,
      path.endsWith(".wonMatches") ? 0 : n
    ])
  );

/**
 * The only writer of the match counters, per mode and for all modes. Credits one player in one
 * conditional update; null for a player already settled under `key`, or with no profile. A win
 * whose daily cap is spent is dropped, and the rest of the settlement is written without it.
 * @param {string} key
 * @param {Settlement} settlement
 * @param {Date} now
 */
async function recordMatch(key, settlement, now) {
  // Counters can only be added to an object, and a profile from before stats existed has none.
  await profiles.updateOne(
    { username: settlement.username, leaderboardStats: null },
    { $set: { leaderboardStats: {} } }
  );
  const withWin = settlement.rivals.length > 0;
  const base = {
    coins: settlement.currency,
    push: {
      matchHistory: {
        $each: [settlement.entry],
        $slice: -MATCH_HISTORY_KEPT
      }
    }
  };
  if (!withWin) return writePlain(settlement, key, now);
  const day = now.toISOString().slice(0, 10);
  // Only one day's counts are kept. The day never moves back, so a settlement that lags behind
  // midnight cannot clear the new day's counts; its own win is not counted.
  await profiles.updateOne(
    { username: settlement.username, "dailyWins.day": { $not: { $gte: day } } },
    { $set: { dailyWins: { day, against: {} } } }
  );
  const counts = settlement.rivals.map((name) => `dailyWins.against.${name}`);
  const written = await writeOnce(
    settlement.username,
    key,
    settlement.xp,
    now,
    {
      ...base,
      inc: { ...settlement.inc, ...winCounts(counts) },
      // Not `$lt`: a rival never beaten has no count yet.
      condition: {
        "dailyWins.day": day,
        $or: counts.map((c) => ({
          [c]: { $not: { $gte: DAILY_WINS_PER_OPPONENT } }
        }))
      }
    }
  );
  if (!written || !("capped" in written)) return written;
  // The win's daily cap was spent: the settlement is written again without the win, and still
  // only once under the key.
  return writePlain(
    { ...settlement, inc: withoutWin(settlement.inc) },
    key,
    now
  );
}

/**
 * Records a player's share. Stored progress the rules refuse would fail every run and stop the
 * whole match from being settled, so that player is paid everything but the XP. Any other failure
 * may pass, so it propagates and the match is settled again.
 * @param {string} key
 * @param {Settlement} settlement
 * @param {Date} now
 */
async function recordShare(key, settlement, now) {
  try {
    return await recordMatch(key, settlement, now);
  } catch (error) {
    if (!(error instanceof ImpossibleFigures)) throw error;
    console.error(`No XP for ${settlement.username} in match ${key}:`, error);
    return recordMatch(key, { ...settlement, xp: null }, now);
  }
}

/**
 * What a credited player is told: the balance, what the XP did and the badge others see.
 * @param {string} username
 * @param {NonNullable<Awaited<ReturnType<typeof writeOnce>>>} written
 */
function creditedOf(username, written) {
  if (!("profile" in written)) return { username };
  const { profile, grant } = written;
  if (!profile) return { username };
  const { equipped, ...standing } = standingOf(profile ?? {});
  const { level, prestige } = standing;
  return {
    username,
    currency: balanceOf(profile),
    ...(grant && {
      xp: {
        gained: grant.xpGained,
        ...standing,
        levelUps: grant.levelUps,
        levelCoins: grant.coins
      }
    }),
    badge: { level, prestige, equipped }
  };
}

/**
 * Grants the XP of a result that is no lobby match, once under `key`: null when it was granted
 * before, there is no profile, or the counts cannot be paid.
 * @param {string} username
 * @param {string} key
 * @param {import("./matchAmounts.js").XpCounts | null} xp
 * @param {Date} now
 */
export async function grantXp(username, key, xp, now) {
  if (!xp || !isPossibleMatch(xp)) {
    console.warn(`No XP for ${key}: its counts cannot be paid.`);
    return null;
  }
  const written = await writeOnce(username, key, xp, now);
  return written && creditedOf(username, written);
}

/**
 * Credits every player of the roster for a finished match and returns who was credited, with the
 * balance, XP and badge afterwards. A player already settled for this match is left alone, so
 * running it again after a failure pays only those still owed.
 * @param {FinishedLobby} lobby
 * @param {Date} now
 */
export async function settleMatch(lobby, now) {
  // A guest has no profile to credit.
  if (lobby.guest) return [];
  const key = settlementKey(lobby.lobbyId, lobby.gameState.startedAt);
  const settlements = computeSettlements(lobby, now);
  if (settlements.some(({ xp }) => !xp)) {
    console.warn(
      `No XP for match ${key}: its question count is missing or below the answers.`
    );
  }
  const credited = [];
  for (const settlement of settlements) {
    const written = await recordShare(key, settlement, now);
    if (written) credited.push(creditedOf(settlement.username, written));
  }
  return credited;
}
