// @ts-check

/**
 * The crowd rules: a prompt has a fixed list of accepted answers, each in a rarity tier, and an
 * answer is worth what its tier says. Nothing another player answers in a match changes its
 * scores, so players who agree on an answer there gain nothing by it; a prompt answered often
 * enough gets its tiers once a day from the first answers of verified, not banned accounts. Pure functions of their
 * arguments.
 */

import { answersMatch, markOf, withMissingRounds } from "./rules.js";

/** The rarity tiers, from the answer most people give to the one almost nobody does. */
export const CROWD_TIERS = /** @type {const} */ ([
  "common",
  "uncommon",
  "rare",
  "super_rare",
  "krillion"
]);

/** Crowd Match pays the other way round from Rare Hunt: the popular answer is worth the most. */
export const CROWD_MATCH_POINTS = {
  common: 100,
  uncommon: 75,
  rare: 50,
  super_rare: 25,
  krillion: 10
};

/** The least share of a prompt's counted answers, in percent, that puts an answer in a tier. */
export const RETIER_SHARE = { common: 20, uncommon: 8, rare: 3, super_rare: 1 };

/**
 * The tier of each listed answer by how many of the counted answers are that one, in the order of
 * `counts`. Whole numbers only, so no rounding decides a boundary.
 * @param {number[]} counts
 * @param {number} total all counted answers of the prompt, unlisted ones included
 * @param {typeof RETIER_SHARE} shares
 * @returns {Tier[]}
 */
export const tiersFromCounts = (counts, total, shares) => {
  const highestFirst = /** @type {[Tier, number][]} */ (
    Object.entries(shares)
  ).sort(([, a], [, b]) => b - a);
  return counts.map(
    (count) =>
      highestFirst.find(
        // an answer nobody gave is krillion, whatever the total
        ([, percent]) => count > 0 && count * 100 >= total * percent
      )?.[0] ?? "krillion"
  );
};

const POINTS = {
  rarehunt: {
    common: 10,
    uncommon: 30,
    rare: 60,
    super_rare: 100,
    krillion: 200
  },
  crowdmatch: CROWD_MATCH_POINTS
};

/** @typedef {keyof typeof CROWD_MATCH_POINTS} Tier */
/** @typedef {keyof typeof POINTS} CrowdRuleset */
/** @typedef {{ _id?: unknown, name: string, aliases?: string[], tier: Tier }} Answer */
/** @typedef {{ answers: Answer[] }} Prompt */
/** @typedef {{ name: string, tier: Tier | null, points: number, players: string[] }} RevealRow */

/** @param {{ name: string, aliases?: string[] }} answer */
export const namesOf = ({ name, aliases = [] }) => [name, ...aliases];

/**
 * The listed answer a typed text is, or null.
 * @param {Prompt} prompt
 * @param {unknown} text
 */
export const matchAnswer = (prompt, text) =>
  prompt.answers.find((answer) =>
    namesOf(answer).some((name) => answersMatch(text, name))
  ) ?? null;

/**
 * @param {string} ruleset rarehunt or crowdmatch
 * @param {Tier} tier
 */
export const crowdPoints = (ruleset, tier) =>
  POINTS[/** @type {CrowdRuleset} */ (ruleset)][tier];

/**
 * What a round's question is to the players: the prompt's text, never its answers.
 * @param {{ _id: unknown, question: string }} prompt
 */
export const promptQuestion = ({ _id, question }) => ({ _id, question });

// The reveal row a typed answer belongs to: its listed answer's, or one per unlisted answer.
/**
 * @param {Map<unknown, RevealRow>} rows
 * @param {Answer | null} answer
 * @param {string} text
 * @param {number} points
 */
function rowFor(rows, answer, text, points) {
  const key =
    answer ??
    [...rows].find(
      ([, row]) => row.tier === null && answersMatch(text, row.name)
    )?.[0] ??
    text;
  const row = rows.get(key) ?? {
    name: answer?.name ?? text,
    tier: answer?.tier ?? null,
    points,
    players: []
  };
  rows.set(key, row);
  return row;
}

// Listed answers from the commonest tier to the rarest, then the unlisted ones.
/** @param {RevealRow} row */
const placeOf = ({ tier }) =>
  tier === null ? CROWD_TIERS.length : CROWD_TIERS.indexOf(tier);

/**
 * Scores one round of a crowd match and builds its reveal, which holds only answers that were
 * given. No speed and no streak part.
 * @param {Record<string, import("./rules.js").PlayerState>} players
 * @param {Record<string, import("./rules.js").StoredAnswer>} answers by username
 * @param {Prompt} prompt
 * @param {{ ruleset: string, number: number }} round
 */
export function crowdRound(players, answers, prompt, { ruleset, number }) {
  /** @type {Map<unknown, RevealRow>} */
  const rows = new Map();
  const scored = Object.fromEntries(
    Object.entries(players).map(([username, state]) => {
      const { option } = Object.hasOwn(answers, username)
        ? answers[username]
        : {};
      const answer = matchAnswer(prompt, option);
      const points = answer ? crowdPoints(ruleset, answer.tier) : 0;
      // A prompt has no correct option: any listed answer is the right one.
      const mark = answer
        ? "correct"
        : markOf("knowledge", option, { correctOption: null });
      if (mark !== "missing") {
        rowFor(rows, answer, String(option), points).players.push(username);
      }
      return [
        username,
        {
          score: (state.score ?? 0) + points,
          correctScore: points,
          streakBonus: 0,
          answerHistory: {
            ...withMissingRounds(state.answerHistory ?? {}, number, "missing"),
            [number]: mark
          }
        }
      ];
    })
  );
  const reveal = [...rows.values()].sort((a, b) => placeOf(a) - placeOf(b));
  return { players: scored, reveal };
}
