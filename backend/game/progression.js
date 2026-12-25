// @ts-check

/**
 * The rules of progression: match XP and its daily slowdown, levels and level-up coins,
 * prestige and the titles after the last one. Pure functions of their arguments, with no
 * database and no clock: the caller passes the UTC day and the stored progress.
 * `scripts/fixtures/progression-vectors.json` holds the cases another implementation replays.
 */

/**
 * @typedef {object} MatchPlay
 * @property {number} answered questions the player answered
 * @property {number} total questions of the match
 * @property {number} correct answers that were right
 * @property {number} questionsToday questions of the player's XP-paying matches earlier today
 * @property {number} prestige
 */

/**
 * @typedef {object} Progress
 * @property {number} level
 * @property {number} xp XP already earned toward the next level
 * @property {number} prestige
 * @property {string | null} [day] the UTC day the count belongs to
 * @property {number} [questionsToday]
 * @property {number | null} [v] version of the stored record
 */
/** @typedef {{ coins: number, unlocks: string[] }} Rewards */

/**
 * Stored or passed figures the rules refuse. They stay refused however often they are retried,
 * which tells a caller this apart from any other RangeError.
 */
export class ImpossibleFigures extends RangeError {}

/** Every number the level and prestige design may change. */
export const PROGRESSION = Object.freeze({
  LEVEL_COST_BASE: 100,
  LEVEL_COST_STEP: 25,
  PRESTIGE_FIRST_LEVEL: 50,
  PRESTIGE_LEVEL_STEP: 15,
  MAX_PRESTIGE: 10,
  MULTIPLIER_STEP: 0.5,
  PRESTIGE_COINS: 500
});

/** What an account has before its first match; a missing stored field reads as these values. */
export const emptyProgress = () => ({
  level: 1,
  xp: 0,
  prestige: 0,
  day: null,
  questionsToday: 0,
  v: null
});

/**
 * The day a match counts on, the same everywhere in the world.
 * @param {Date} date
 */
export const utcDay = (date) => date.toISOString().slice(0, 10);

/**
 * The level needed for prestige number `number` (1 to MAX_PRESTIGE).
 * @param {number} number
 */
export const prestigeLevel = (number) =>
  PROGRESSION.PRESTIGE_FIRST_LEVEL +
  PROGRESSION.PRESTIGE_LEVEL_STEP * (number - 1);

/** The questions of one match in the daily count: a longer match is paid in slices of this. */
const SLICE_QUESTIONS = 10;
const FINISH_XP = 20;
const CORRECT_XP = 5;
const FIRST_MATCH_XP = 50;
const FULL_PAY_MATCHES = 5;
const DAILY_DECAY = 0.85;
const DAILY_FLOOR = 0.2;

/**
 * The share of its XP that the day's match number `position` pays.
 * @param {number} position
 */
export const dailyFactor = (position) =>
  position <= FULL_PAY_MATCHES
    ? 1
    : Math.max(DAILY_FLOOR, DAILY_DECAY ** (position - FULL_PAY_MATCHES));

/** @param {number} prestige */
export const xpMultiplier = (prestige) =>
  1 + PROGRESSION.MULTIPLIER_STEP * prestige;

/** @param {number} count */
export const isCount = (count) => Number.isInteger(count) && count >= 0;

/**
 * Whether counts describe a match somebody could have played: XP is worked out from no others.
 * @param {{ answered: number, total: number, correct: number }} counts
 */
export const isPossibleMatch = ({ answered, total, correct }) =>
  [answered, total, correct].every(isCount) &&
  total >= 1 &&
  correct <= answered &&
  answered <= total;

/**
 * A match nobody could have played is refused, so it can neither pay above the rules nor
 * store a figure that is not a number.
 * @param {MatchPlay} play
 */
function refuseImpossibleMatch(play) {
  const possible =
    isPossibleMatch(play) &&
    isCount(play.questionsToday) &&
    isCount(play.prestige) &&
    play.prestige <= PROGRESSION.MAX_PRESTIGE;
  if (!possible) throw new ImpossibleFigures("Impossible match figures.");
}

/**
 * The XP of one match, unrounded; winning is worth nothing. The caller adds `total` to
 * `questionsToday` only when the result is above 0.
 * @param {MatchPlay} play
 */
export function matchXp(play) {
  refuseImpossibleMatch(play);
  const { answered, total, correct, questionsToday } = play;
  const slices = total / SLICE_QUESTIONS;
  const finish = 2 * answered >= total ? FINISH_XP * slices : 0;
  const base = finish + CORRECT_XP * correct;
  if (base === 0) return 0;
  // counted in whole questions, so short matches never drift into a later position
  const played = Math.ceil(questionsToday / SLICE_QUESTIONS);
  let xp = questionsToday === 0 ? FIRST_MATCH_XP : 0;
  for (let slice = 1; slice <= Math.ceil(slices); slice++) {
    const weight = Math.min(1, slices - (slice - 1)) / slices;
    xp += base * weight * dailyFactor(played + slice);
  }
  return xp * xpMultiplier(play.prestige);
}

const LEVEL_COINS = 25;
const TENTH_LEVEL_COINS = 250;
const UNLOCK_LEVELS = [5, 10, 20, 30, 40, 50];
/** After the last prestige, every level divisible by this gives a title. */
const TITLE_EVERY = 100;

/**
 * Whether the endless run gives a title at this level.
 * @param {number} level
 */
export const isTitleLevel = (level) => level % TITLE_EVERY === 0;

/**
 * The XP that takes a player from `level` to the next one.
 * @param {number} level
 */
export const levelCost = (level) =>
  PROGRESSION.LEVEL_COST_BASE + PROGRESSION.LEVEL_COST_STEP * (level - 1);

/**
 * An account's progress and equipped items as they are shown; one with none reads as new.
 * @param {{ progress?: Partial<Progress>, cosmetics?: { equipped?: object } }} profile
 */
export function standingOf({ progress, cosmetics }) {
  const { level, xp, prestige } = { ...emptyProgress(), ...progress };
  return {
    level,
    xp,
    xpToNext: levelCost(level),
    prestige,
    equipped: cosmetics?.equipped ?? {}
  };
}

/**
 * What a screen shows of the ladder after `done` prestiges, so that it copies none of it.
 * @param {number} done
 */
export function ladderAfter(done) {
  const number = done + 1;
  return {
    xpMultiplier: xpMultiplier(done),
    nextPrestige:
      number > PROGRESSION.MAX_PRESTIGE
        ? null
        : {
            number,
            level: prestigeLevel(number),
            coins: PROGRESSION.PRESTIGE_COINS,
            xpMultiplier: xpMultiplier(number),
            levelAfter:
              number < PROGRESSION.MAX_PRESTIGE
                ? prestigeLevel(number + 1)
                : null
          }
  };
}

/**
 * @param {number} level the level just reached
 * @param {number} prestigeCount
 */
function unlocksAt(level, prestigeCount) {
  if (UNLOCK_LEVELS.includes(level)) return [`level-${level}`];
  const titled =
    prestigeCount === PROGRESSION.MAX_PRESTIGE && isTitleLevel(level);
  return titled ? [`title-${level}`] : [];
}

/**
 * Adds XP, climbing every level it pays for. A missing field of the stored progress reads
 * as its starting value.
 * @param {Partial<Progress>} state
 * @param {number} gain
 * @returns {{ state: Progress, rewards: Rewards }}
 */
export function applyXp(state, gain) {
  const { level = 1, xp = 0, prestige: prestigeCount = 0, ...rest } = state;
  // an infinite gain would never stop climbing
  if (!Number.isFinite(gain) || gain < 0) {
    throw new ImpossibleFigures(
      "XP gain must be a finite number of 0 or more."
    );
  }
  let reached = level;
  let left = xp + gain;
  let coins = 0;
  const unlocks = [];
  while (left >= levelCost(reached)) {
    left -= levelCost(reached);
    reached += 1;
    coins += reached % 10 === 0 ? TENTH_LEVEL_COINS : LEVEL_COINS;
    unlocks.push(...unlocksAt(reached, prestigeCount));
  }
  return {
    state: { ...rest, level: reached, xp: left, prestige: prestigeCount },
    rewards: { coins, unlocks }
  };
}

/**
 * Starts the next run at level 1, carrying over the XP left in the level without multiplying
 * it again. Null when there is no further prestige or the level is not high enough.
 * @param {Partial<Progress>} state
 */
export function prestige(state) {
  const { level = 1, xp = 0, prestige: done = 0, ...rest } = state;
  const next = done + 1;
  if (next > PROGRESSION.MAX_PRESTIGE || level < prestigeLevel(next)) {
    return null;
  }
  const carried = applyXp({ ...rest, level: 1, xp: 0, prestige: next }, xp);
  return {
    state: carried.state,
    rewards: {
      coins: PROGRESSION.PRESTIGE_COINS + carried.rewards.coins,
      unlocks: [`prestige-${next}`, ...carried.rewards.unlocks]
    }
  };
}
