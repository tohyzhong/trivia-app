// @ts-check
import { APIError, TypeSafeClient } from "@typesafe-ai/sdk";
import { z } from "zod";
import { CASE_INSENSITIVE } from "../models/collation.js";
import JevUsage from "../models/JevUsage.js";
import { hit } from "./limits.js";

// One bound for a whole `ask`: counting, sending, waiting and the retry.
const TIMEOUT_MS = 2000;
// The service is asked once more only after "slow down" (429) or "overloaded" (529), and only when
// it says to wait a second or less.
const BUSY = new Set([429, 529]);
const MAX_RETRY_AFTER_MS = 1000;
const MAX_REPLY_BYTES = 64 * 1024;
// Several times the longest state a caller has: a meme's description and a question.
const MAX_STATE_CHARS = 10_000;
// SDK 0.7 reads this text as a picture it was not given and refuses to send it. A player can type it.
const PICTURE_REFERENCE = /<image:[0-9a-f]{32}>/;

/** @typedef {import("@typesafe-ai/sdk").Questions} Questions */
/** @typedef {import("@typesafe-ai/sdk").SystemOneRequest<Questions>} Request */
/** @typedef {Pick<TypeSafeClient, "systemOne">} Client */

const text = z.string().trim().min(1);
// No default cap: without one the switch stays off.
const settings = z.object({
  JEV_ENABLED: z.literal("true"),
  TYPESAFE_API_KEY: text,
  JEV_DAILY_CALLS: z.coerce.number().int().positive()
});

/** Whether the judging service may be called: switched on, with a key and a daily cap. */
export const jevEnabled = (env = process.env) =>
  settings.safeParse(env).success;

// The SDK reads a whole body whatever its size, so the bound is kept on the way in.
/**
 * @param {string} url
 * @param {RequestInit} [init]
 */
async function cappedFetch(url, init) {
  const response = await fetch(url, init);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_REPLY_BYTES) throw new Error("reply too large");
    chunks.push(chunk);
  }
  return new Response(chunks.length ? Buffer.concat(chunks) : null, response);
}

/** @type {Client | undefined} */
let replacement;
/**
 * Replaces the SDK client, for tests; `undefined` goes back to the real one.
 * @param {Client | undefined} client
 */
export function setJevClient(client) {
  replacement = client;
}
// Logging off: at its debug level the SDK prints what players typed.
const sdk = () =>
  replacement ?? new TypeSafeClient({ logLevel: "off", fetch: cappedFetch });

const count = z.number().int().positive();
const scopeShape = z.object({
  key: z.string().min(1),
  limit: count,
  windowMs: count,
  maxChars: count,
  user: z.string().min(1).optional()
});

// `state` as it is sent: there is something, each string and key is within the caller's cap, and
// the whole is within ours.
/**
 * @param {unknown} state
 * @param {number} maxChars
 */
function withinCap(state, maxChars) {
  let longest = 0;
  const sent = JSON.stringify(state, (key, value) => {
    const length = typeof value === "string" ? value.length : 0;
    longest = Math.max(longest, key.length, length);
    return value;
  });
  if (sent === undefined || sent === "null") return false;
  if (PICTURE_REFERENCE.test(sent)) return false;
  return sent.length <= MAX_STATE_CHARS && longest <= maxChars;
}

/**
 * @param {string} day
 * @param {string | null} user
 * @param {number} cap
 */
async function claim(day, user, cap) {
  const filter = { day, user, calls: { $lt: cap } };
  const add = { $inc: { calls: 1 } };
  // A name counts as one account in any case, as in the user model.
  const names = { collation: CASE_INSENSITIVE };
  try {
    await JevUsage.updateOne(filter, add, { ...names, upsert: true });
    return true;
  } catch (error) {
    if (/** @type {{ code?: number }} */ (error).code !== 11000) throw error;
    // The row is there already: full, or just made by a parallel first call.
    return (await JevUsage.updateOne(filter, add, names)).modifiedCount === 1;
  }
}

// The account first: a call it is refused must not use up anyone else's share. Its unit is given
// back when the app's day is then full, because no call is made for it.
/**
 * Claims a call from the account's share of the day, then from the app's whole day.
 * @param {string | undefined} user
 * @param {number} cap
 * @returns {Promise<"share" | "budget" | null>} which day's cap refused the call, or null
 */
async function claimCall(user, cap) {
  // Nothing is counted without the unique index; a failed build stays failed, so calls stay refused.
  await JevUsage.init();
  const day = new Date().toISOString().slice(0, 10);
  const own = Math.max(10, Math.floor(cap / 20));
  if (user && !(await claim(day, user, own))) return "share";
  if (await claim(day, null, cap)) return null;
  if (user) {
    await JevUsage.updateOne(
      { day, user },
      { $inc: { calls: -1 } },
      { collation: CASE_INSENSITIVE }
    );
  }
  return "budget";
}

/** @param {"off" | "budget" | "share" | "rate" | "busy" | "timeout" | "error"} reason */
const refused = (reason) => ({ ok: /** @type {const} */ (false), reason });

/** @param {unknown} value */
const isMap = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// A question the SDK would refuse to send, or of a kind never answered here, has no answer shape.
/** @param {{ instructions?: unknown, criteria?: unknown }} question */
const yesNo = ({ instructions, criteria }) => {
  if (criteria != null && !isMap(criteria)) return null;
  const described = Object.values(criteria ?? {}).some((v) => v != null);
  if (instructions == null && !described) return null;
  return z.object({ type: z.literal("noul"), noul: z.number().min(0).max(1) });
};

/** @param {unknown} rubric */
const scored = (rubric) => {
  if (!Array.isArray(rubric) || rubric.length < 2) return null;
  const score = z
    .number()
    .min(0)
    .max(rubric.length - 1);
  return z.object({ type: z.literal("score"), score });
};

/** @param {Questions[string]} question */
const answerShape = (question) => {
  if (question?.type === "noul") return yesNo(question);
  return question?.type === "score" ? scored(question.criteria) : null;
};

// Built from the questions asked, so nothing else the service sends reaches a caller; null when
// they cannot be sent.
/** @param {Questions} questions */
function replyShape(questions) {
  if (!isMap(questions)) return null;
  const shapes = Object.entries(questions).map(([name, question]) => [
    name,
    answerShape(question)
  ]);
  if (!shapes.length || shapes.some(([, shape]) => !shape)) return null;
  return z.object({ answers: z.object(Object.fromEntries(shapes)) });
}

/**
 * @param {unknown} error
 * @returns {error is APIError}
 */
const isBusy = (error) => error instanceof APIError && BUSY.has(error.status);

// NaN, which is never retried, when the reply names no delay in a number.
/** @param {Headers} headers */
const retryAfterMs = (headers) => {
  const ms = headers.get("retry-after-ms");
  return ms ? Number(ms) : Number(headers.get("retry-after") || NaN) * 1000;
};

/**
 * @param {Request} request
 * @param {AbortSignal} signal
 */
async function send(request, signal) {
  // The SDK's own retries are off: they wait up to a minute and repeat other failures too.
  const options = { signal, timeout: TIMEOUT_MS, retry: { maxRetries: 0 } };
  try {
    return await sdk().systemOne(request, options);
  } catch (error) {
    const wait = isBusy(error) ? retryAfterMs(error.headers) : NaN;
    if (!(wait >= 0 && wait <= MAX_RETRY_AFTER_MS)) throw error;
    await new Promise((resolve) => setTimeout(resolve, wait));
    // The deadline may have passed during the wait.
    signal.throwIfAborted();
    return sdk().systemOne(request, options);
  }
}

/**
 * @param {Parameters<typeof ask>[0]} request
 * @param {AbortSignal} signal
 */
async function answer({ state, questions, scope }, signal) {
  const env = settings.safeParse(process.env);
  if (!env.success) return refused("off");
  const limits = scopeShape.safeParse(scope);
  // Everything that would stop the send is refused here, before a unit is taken.
  const shape = replyShape(questions);
  if (!limits.success || !shape || !withinCap(state, limits.data.maxChars))
    return refused("error");
  const { key, limit, windowMs, user } = limits.data;
  if (!hit(`jev:${key}`, limit, windowMs).allowed) return refused("rate");
  const spentDay = await claimCall(user, env.data.JEV_DAILY_CALLS);
  if (spentDay) return refused(spentDay);
  // Nothing is sent for a caller that has already been answered.
  signal.throwIfAborted();
  const reply = await send({ state, questions }, signal);
  return { ok: true, answers: shape.parse(reply).answers };
}

/**
 * Asks the judging service about `state`, and never throws.
 *
 * `questions` are the caller's own fixed strings, of type `noul` or `score`; anything a player
 * typed goes in `state` and nowhere else. `scope.key`, `limit` and `windowMs` are the caller's rate
 * limit. On a player's call `scope.key` includes the account, or one player uses up everyone's
 * limit; only a server job has a global key. No string in `state`, keys included, may be longer
 * than `scope.maxChars`, and the whole has a cap of its own. `scope.user` is
 * the account the call is made for: every call made on behalf of a player passes it, so that the
 * account's share of the day applies; only server jobs omit it. Callers pass accounts, never guests.
 * The account's unit is claimed first, and given back when the whole app's day is then full.
 *
 * Only `ok: true` carries a verdict. Treat every other result as "no verdict". `rate` and `budget`
 * refuse before any call is sent; `busy` is the service itself answering 429 or 529, after a call
 * was sent and its unit taken.
 *
 * @param {{
 *   state: Request["state"],
 *   questions: import("@typesafe-ai/sdk").Questions,
 *   scope: { key: string, limit: number, windowMs: number, maxChars: number, user?: string }
 * }} request
 * @returns {Promise<
 *   | { ok: true, answers: Record<string,
 *       { type: "noul", noul: number } | { type: "score", score: number }> }
 *   | { ok: false, reason: "off" | "budget" | "share" | "rate" | "busy" | "timeout" | "error" }
 * >}
 */
export async function ask(request) {
  const deadline = new AbortController();
  let timer;
  const expired = new Promise((resolve) => {
    timer = setTimeout(() => {
      resolve(refused("timeout"));
      deadline.abort();
    }, TIMEOUT_MS);
  });
  try {
    return await Promise.race([answer(request, deadline.signal), expired]);
  } catch (error) {
    // A busy service (429, 529) is the service itself, not the caller's rate limit; every other
    // failure is an error like any other.
    return refused(isBusy(error) ? "busy" : "error");
  } finally {
    clearTimeout(timer);
  }
}
