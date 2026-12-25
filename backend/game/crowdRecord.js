import AnswerTally from "../models/AnswerTally.js";
import CrowdAnswer from "../models/CrowdAnswer.js";
import User from "../models/User.js";
import { isBlocked } from "../utils/textSafety.js";
import { MAX_CHARS, MIN_CHARS } from "./answerTally.js";
import { matchAnswer } from "./crowd.js";
import { isAnswer, normalizeAnswer } from "./rules.js";

// The most suggestions one prompt holds, so typed junk cannot grow the queue without end.
const MAX_SUGGESTIONS = 200;

// The unlisted texts fit to suggest, each with how many players typed it.
function suggestionsFrom(texts) {
  const byNorm = new Map();
  for (const text of texts) {
    const norm = normalizeAnswer(text);
    const { length } = [...norm];
    if (length < MIN_CHARS || length > MAX_CHARS || isBlocked(text)) continue;
    const entry = byNorm.get(norm) ?? {
      sample: text.slice(0, MAX_CHARS),
      count: 0
    };
    entry.count += 1;
    byNorm.set(norm, entry);
  }
  return byNorm;
}

async function queueSuggestion(questionId, norm, { sample, count }, now) {
  const filter = { questionId, norm };
  const update = { $inc: { count }, $set: { lastAt: now } };
  const { matchedCount } = await AnswerTally.updateOne(filter, update);
  if (matchedCount) return;
  // shortcut: lobbies closing at once can each pass the cap by their own few rows; a counter on
  // the prompt would make it exact.
  const held = await AnswerTally.countDocuments({ questionId, kind: "prompt" });
  if (held >= MAX_SUGGESTIONS) return;
  await AnswerTally.updateOne(
    filter,
    { ...update, $setOnInsert: { sample, kind: "prompt" } },
    { upsert: true }
  );
}

async function suggest(questionId, texts, now) {
  for (const [norm, entry] of suggestionsFrom(texts)) {
    try {
      await queueSuggestion(questionId, norm, entry, now);
    } catch (error) {
      console.error("Crowd suggestion failed", error);
    }
  }
}

// Stores each account's first answer to the prompt — an unlisted one keeps its normalised text,
// so the nightly re-tiering counts it again once staff add that answer to the list; a number is
// an option, not words — and answers which entries of `typed` were new.
async function storeFirstAnswers(promptId, typed, now) {
  const operations = typed.map(({ user, answer, text }) => {
    const stored = { answer: answer?._id ?? null, at: now };
    if (!answer && typeof text === "string") {
      stored.text = normalizeAnswer(text);
    }
    return {
      updateOne: {
        filter: { prompt: promptId, user },
        update: { $setOnInsert: stored },
        upsert: true
      }
    };
  });
  let stored;
  try {
    stored = await CrowdAnswer.bulkWrite(operations, { ordered: false });
  } catch (error) {
    console.error("Crowd answers failed", error);
    // The rows the failed batch did store are still named by its result.
    stored = error.result;
  }
  return typed.filter((_, index) =>
    Object.hasOwn(stored?.upsertedIds ?? {}, index)
  );
}

// A deleted account's rows must not come back under a name that is free again.
async function ofExistingAccounts(typed) {
  const names = await User.distinct("username", {
    username: { $in: typed.map((t) => t.user) }
  });
  return typed.filter((t) => names.includes(t.user));
}

/**
 * Stores what a closed crowd round teaches: each account's first answer to the prompt (an unlisted
 * one with its normalised text), and, for staff to review, the unlisted ones among those first
 * answers. So a suggestion counts an account once. The caller does not await it; a failure is
 * logged and never undoes the close.
 * @param {Record<string, any>} lobby the lobby as it was when the round closed
 * @param {Date} now
 */
export async function recordCrowdAnswers({ gameState, players }, now) {
  try {
    const prompt = gameState.promptDocs[gameState.round - 1];
    const answers = gameState.answers ?? {};
    const typed = Object.keys(players)
      .filter((user) => Object.hasOwn(answers, user))
      .map((user) => ({ user, text: answers[user].option }))
      .filter(({ text }) => isAnswer(text))
      .map((entry) => ({ ...entry, answer: matchAnswer(prompt, entry.text) }));
    const known = typed.length ? await ofExistingAccounts(typed) : [];
    if (!known.length) return;

    const first = await storeFirstAnswers(prompt._id, known, now);
    await suggest(
      prompt._id,
      first.filter((t) => !t.answer).map((t) => String(t.text)),
      now
    );
  } catch (error) {
    console.error("Crowd answers failed", error);
  }
}
