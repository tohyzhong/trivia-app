// @ts-check

import { formatOf, modeOf } from "./rules.js";

/**
 * The scoring rules a lobby can be set to. This module is the only reader of the stored setting,
 * so a lobby that stores none plays as points everywhere.
 */
export const RULESETS = /** @type {const} */ ([
  "points",
  "quickdraw",
  "lives",
  "rarehunt",
  "crowdmatch",
  "twentyq"
]);

/** What a save or a start of a lobby type that cannot play the settings is told. */
export const UNFIT_MESSAGE = "This mode does not fit that lobby type.";

/** @typedef {{ ruleset?: string, teams?: boolean, lives?: number }} Settings */

// A prompt's answer is typed, and a team cannot vote on one.
const typedAndAlone = (
  /** @type {string} */ mode,
  /** @type {string} */ format
) => format === "knowledge" && mode !== "coop";

// Whether each rule can be played by a lobby type; a rule not listed fits none.
const FITS = new Map([
  ["points", () => true],
  ["quickdraw", (/** @type {string} */ mode) => mode !== "coop"],
  [
    "lives",
    (/** @type {string} */ mode, /** @type {Settings} */ { teams }) =>
      mode === "versus" && !teams
  ],
  [
    "rarehunt",
    (
      /** @type {string} */ mode,
      /** @type {Settings} */ _settings,
      /** @type {string} */ format
    ) => typedAndAlone(mode, format)
  ],
  [
    "crowdmatch",
    (
      /** @type {string} */ mode,
      /** @type {Settings} */ _settings,
      /** @type {string} */ format
    ) => typedAndAlone(mode, format)
  ],
  [
    "twentyq",
    (
      /** @type {string} */ mode,
      /** @type {Settings} */ _settings,
      /** @type {string} */ format
    ) => typedAndAlone(mode, format)
  ]
]);

/** @param {{ gameSettings?: Settings }} lobby */
export const rulesetOf = ({ gameSettings }) =>
  gameSettings?.ruleset ?? "points";

// Teams are two sides of a versus match, each scored by the rule's own points.
const TEAM_RULESETS = new Set(["points", "quickdraw"]);

/**
 * @param {string} gameType
 * @param {Settings} settings the settings as they would be stored
 */
export const rulesetFits = (gameType, settings) => {
  const ruleset = rulesetOf({ gameSettings: settings });
  const mode = modeOf(gameType);
  if (settings.teams && !(mode === "versus" && TEAM_RULESETS.has(ruleset))) {
    return false;
  }
  return FITS.get(ruleset)?.(mode, settings, formatOf(gameType)) ?? false;
};

/** Whether the stored lobby plays Last Meme Standing, as an aggregation expression. */
export const STORED_AS_LIVES = { $eq: ["$gameSettings.ruleset", "lives"] };

/**
 * Where a match's rounds come from: the question bank, the prompts or the hidden memes.
 * @param {string} ruleset
 */
export const sourceOf = (ruleset) => {
  if (ruleset === "twentyq") return "memes";
  return ruleset === "rarehunt" || ruleset === "crowdmatch"
    ? "prompts"
    : "bank";
};

/**
 * A filter for the lobbies whose rounds are answered and locked in; in Meme 20 Questions the meme
 * is guessed instead.
 */
export const ANSWERED_LOBBIES = { "gameSettings.ruleset": { $ne: "twentyq" } };

/**
 * The rounds that count toward XP: all of them, but in Last Meme Standing only the regular ones
 * that were played, since it can end early and its sudden-death questions are not counted.
 * @param {{ gameSettings: Settings & { numQuestions: number },
 *   gameState?: { round?: number } }} lobby
 */
export const countedRounds = ({ gameSettings, gameState }) =>
  rulesetOf({ gameSettings }) === "lives"
    ? Math.min(gameState?.round ?? 0, gameSettings.numQuestions)
    : gameSettings.numQuestions;

/**
 * Whether a match's score goes to the leaderboard; the scales of the other rules differ.
 * @param {string} ruleset
 */
export const paysLeaderboardScore = (ruleset) =>
  ruleset === "points" || ruleset === "lives";

/**
 * The stored mode a combination was checked against, as a filter: the write it guards applies only
 * while the mode is still that one. Null matches a field the lobby does not store.
 * @param {Settings} settings
 */
export const storedModeFilter = ({ ruleset, teams, lives }) => ({
  "gameSettings.ruleset": ruleset ?? null,
  "gameSettings.teams": teams ?? null,
  "gameSettings.lives": lives ?? null
});

/**
 * Whether the lobby's rule refuses a power-up. Double Points would break the Quick Draw ceiling of
 * 800 paid points a question and the tier points of a prompt, and a prompt has no one answer to
 * hint at. A hidden meme's round takes none: a hint would give its name away.
 * @param {{ gameSettings?: Settings }} lobby
 * @param {string} name the power-up
 */
export const refusesPowerup = (lobby, name) => {
  const ruleset = rulesetOf(lobby);
  if (sourceOf(ruleset) === "memes") return true;
  if (sourceOf(ruleset) === "prompts") {
    return name === "Double Points" || name === "Hint Boost";
  }
  return ruleset === "quickdraw" && name === "Double Points";
};
