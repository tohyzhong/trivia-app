// @ts-check

import JudgedAnswer from "../models/JudgedAnswer.js";
import { ask, jevEnabled } from "../utils/jev.js";
import { answerKey, normalizeAnswer } from "./answerText.js";
import { isNearAnswer } from "./nearMiss.js";
import { formatOf } from "./rules.js";
import { rulesetOf } from "./rulesets.js";

const THRESHOLD = 0.9;
// Characters of the normalised text; a longer one is never sent.
const MAX_CHARS = 40;
const SCOPE_WINDOW_MS = 10 * 60 * 1000;
const SCOPE_LIMIT = 30;
// How long a call that gave no verdict is not repeated.
const REMEMBER_MS = 30_000;
// Refused before any call was made (the account has no call left), so the next player who typed
// the text is tried. `share` is the account's own share of the day, `budget` the day as a whole;
// a busy service is not here: that call was sent and paid for.
const REFUSED = new Set(["rate", "budget", "share"]);
// Those that play question bank answers; a mode with answers of its own is not judged.
const BANK_RULESETS = new Set(["points", "quickdraw", "lives"]);
// Fixed text: what a player typed reaches the service inside `state` only.
const QUESTIONS = Object.freeze({
  same: Object.freeze({
    type: /** @type {const} */ ("noul"),
    instructions:
      "Does `typed` name the same meme as `canonical`? `aliases` are other names of that meme."
  })
});

/**
 * @typedef {import("./rules.js").Question
 *   & { _id: import("mongoose").Types.ObjectId, aliases?: string[] }} Question
 */

/**
 * Each different near miss of the round by its normalised text, with the players who typed it in
 * roster order.
 * @param {Record<string, unknown>} players
 * @param {{ question: Question, answers?: Record<string, { option?: unknown }> }} gameState
 */
function nearMisses(players, { question, answers = {} }) {
  /** @type {Map<string, string[]>} */
  const found = new Map();
  for (const username of Object.keys(players)) {
    if (!Object.hasOwn(answers, username)) continue;
    const { option } = answers[username];
    if (typeof option !== "string") continue;
    const norm = normalizeAnswer(option);
    if ([...norm].length > MAX_CHARS) continue;
    const typers = found.get(norm);
    if (typers) typers.push(username);
    else if (isNearAnswer(option, question)) found.set(norm, [username]);
  }
  return found;
}

/**
 * @param {Question} question
 * @param {string} norm
 * @param {string} username whose share of the judge this call takes
 */
function askAs({ correctOption, aliases }, norm, username) {
  // Only texts are sent: a malformed list must not get every call refused.
  const names = Array.isArray(aliases)
    ? aliases.filter((alias) => typeof alias === "string")
    : [];
  const state = {
    typed: norm,
    canonical: String(correctOption),
    aliases: names
  };
  // The client's cap counts the key names too.
  const sent = [...Object.keys(state), norm, state.canonical, ...names];
  return ask({
    state,
    questions: QUESTIONS,
    scope: {
      key: `near-miss:${username}`,
      limit: SCOPE_LIMIT,
      windowMs: SCOPE_WINDOW_MS,
      maxChars: Math.max(...sent.map((text) => text.length)),
      user: username
    }
  });
}

/**
 * The stored verdict, else the service's.
 * @param {{ questionId: Question["_id"], canonical: string, norm: string }} key
 * @param {Question} question
 * @param {string[]} typers the players who typed the text
 * @returns {Promise<boolean | null>} whether accepted; null for a failed call not to repeat yet
 */
async function fetchVerdict(key, question, [payer, next]) {
  const known = await JudgedAnswer.findOne(key).lean();
  if (known) return known.accepted;
  const own = await askAs(question, key.norm, payer);
  const retry = !own.ok && REFUSED.has(own.reason) && next;
  const reply = retry ? await askAs(question, key.norm, next) : own;
  // A spent share is free to find out again, and another account may have some left: a refusal of
  // the day's caps (`share`, `budget`) sent nothing. After anything else the service may have been
  // called.
  const spent = [own, reply].every(
    (r) => !r.ok && (r.reason === "budget" || r.reason === "share")
  );
  if (!reply.ok) return spent ? false : null;
  const { same } = reply.answers;
  // Without the unique index two instances could each store a verdict of their own.
  await JudgedAnswer.init();
  const first = await JudgedAnswer.findOneAndUpdate(
    key,
    {
      $setOnInsert: {
        accepted: same.type === "noul" && same.noul >= THRESHOLD
      }
    },
    { upsert: true, returnDocument: "after" }
  ).lean();
  return first?.accepted === true;
}

// The calls under way, and for REMEMBER_MS those that gave no verdict, so that closes running at
// once and a retried close share one call. A stored verdict is read from the database instead.
// Held in this server process only, so a restart forgets it (one instance is the stated
// precondition, as for the other in-memory limits). It is kept per text, not per lobby: another
// lobby with the same question and text gets "no verdict" for those seconds too.
/** @type {Map<string, Promise<boolean | null>>} */
const recent = new Map();

/**
 * @param {Question} question
 * @param {string} norm
 * @param {string[]} typers
 */
function verdictFor(question, norm, typers) {
  const key = {
    questionId: question._id,
    canonical: normalizeAnswer(String(question.correctOption)),
    norm
  };
  const id = `${key.questionId}:${key.canonical}:${norm}`;
  const running = recent.get(id);
  if (running) return running;
  const verdict = fetchVerdict(key, question, typers);
  recent.set(id, verdict);
  const forget = () => recent.delete(id);
  const forgetLater = () => setTimeout(forget, REMEMBER_MS).unref();
  verdict.then(
    (accepted) => (accepted === null ? forgetLater() : forget()),
    forgetLater
  );
  return verdict;
}

// Guests can replay at will, so their answers never take a call.
/** @param {any} lobby */
const isJudged = (lobby) =>
  !lobby.guest &&
  formatOf(lobby.gameType) === "knowledge" &&
  BANK_RULESETS.has(rulesetOf(lobby));

/**
 * The `answerKey` of each typed answer of the open round that the judge takes as right. None with
 * the switch off, when stored verdicts do not apply either. A failing judge or verdict store is
 * logged and never stops the close.
 * @param {any} lobby
 * @returns {Promise<Set<string> | null>} null when there was no near miss to judge
 */
export async function judgeNearMisses(lobby) {
  if (!jevEnabled() || !isJudged(lobby)) return null;
  const { players, gameState } = lobby;
  const misses = nearMisses(players, gameState);
  if (!misses.size) return null;
  const accepted = new Set();
  await Promise.all(
    [...misses].map(async ([norm, typers]) => {
      try {
        if (await verdictFor(gameState.question, norm, typers))
          accepted.add(answerKey(norm));
      } catch (error) {
        console.error("Near-miss judge failed", error);
      }
    })
  );
  return accepted;
}
