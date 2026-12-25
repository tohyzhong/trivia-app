// @ts-check

import { RETIER_SHARE, matchAnswer, tiersFromCounts } from "../game/crowd.js";
import CrowdAnswer from "../models/CrowdAnswer.js";
import Prompt from "../models/Prompt.js";
import User from "../models/User.js";

// The fewest counted answers a prompt needs before its shares say anything.
const MIN_COUNTED = 200;

// How many accounts gave each answer of a prompt, keyed by the listed answer's id (or "null" for
// what no listed answer is yet). Each account's one stored answer counts while the account is
// verified and not game-banned, so staff undo a steering attempt by banning its accounts. An
// unlisted stored answer counts for the listed answer its kept text spells, once staff add it.
/** @param {{ _id: unknown, answers: import("../game/crowd.js").Prompt["answers"] }} prompt */
async function countsOf({ _id, answers }) {
  const rows = await CrowdAnswer.aggregate([
    { $match: { prompt: _id } },
    {
      $lookup: {
        from: User.collection.name,
        localField: "user",
        foreignField: "username",
        // nothing else of an account, so no password hash or second-factor secret is read
        pipeline: [{ $project: { _id: 0, verified: 1, gameBan: 1 } }],
        as: "account"
      }
    },
    {
      $match: { "account.verified": true, "account.gameBan": { $ne: true } }
    },
    {
      $group: { _id: { answer: "$answer", text: "$text" }, count: { $sum: 1 } }
    }
  ]);
  const counts = new Map();
  for (const {
    _id: { answer, text },
    count
  } of rows) {
    const id = String(
      answer ?? matchAnswer({ answers }, text ?? "")?._id ?? null
    );
    counts.set(id, (counts.get(id) ?? 0) + count);
  }
  return counts;
}

// How many counted accounts a listed answer has: the one place that number is taken.
/**
 * @param {Map<string, number>} counts
 * @param {{ _id?: unknown }} answer
 */
const countOf = (counts, answer) => counts.get(String(answer._id)) ?? 0;

// Sets the tiers that differ from the stored ones, each found by its answer's id: an editor may
// have renamed, added or removed answers since they were read, and none of that is written back.
/** @param {{ _id: unknown, answers: import("../game/crowd.js").Prompt["answers"] }} prompt */
async function retier({ _id, answers }) {
  const counts = await countsOf({ _id, answers });
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  if (total < MIN_COUNTED) return false;

  const tiers = tiersFromCounts(
    answers.map((answer) => countOf(counts, answer)),
    total,
    RETIER_SHARE
  );
  const changed = answers
    .map((answer, i) => ({ id: answer._id, from: answer.tier, to: tiers[i] }))
    .filter(({ from, to }) => from !== to);
  if (!changed.length) return false;

  await Prompt.updateOne(
    { _id },
    {
      $set: Object.fromEntries(
        changed.map(({ to }, i) => [`answers.$[a${i}].tier`, to])
      )
    },
    { arrayFilters: changed.map(({ id }, i) => ({ [`a${i}._id`]: id })) }
  );
  return true;
}

/**
 * Gives the answers of every approved, not retired prompt with enough counted answers the tier of
 * their share.
 * Running it again, or after it stopped half-way, ends in the same tiers; a running match keeps
 * the copy of the prompt it started with.
 * @returns {Promise<number>} how many prompts were written
 */
export async function retierPrompts() {
  // the prompts a match can draw
  const drawable = { approved: true, retired: { $ne: true } };
  const prompts = await Prompt.find(drawable, "answers").lean();
  let written = 0;
  for (const prompt of prompts) {
    if (await retier(prompt)) written += 1;
  }
  return written;
}
