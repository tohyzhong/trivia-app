// Reads the trending meme ranking. The reply is untrusted: only an id, a name and the position survive.
import { z } from "zod";
import AnswerName from "../models/AnswerName.js";
import { isAllowed } from "./textSafety.js";

/** Whether the owner has switched the trend intake on. */
export const isTrendIntakeOn = () => process.env.TREND_INTAKE === "on";

/** The norms among `rows` that a live knowledge question already has as its answer. */
export async function knownNorms(rows) {
  const norms = await AnswerName.find({
    norm: { $in: rows.map((row) => row.norm) },
    count: { $gt: 0 }
  }).distinct("norm");
  return new Set(norms);
}

export const TRENDS_URL = "https://api.imgflip.com/get_memes";
const TIMEOUT_MS = 10_000;
const MAX_BODY_BYTES = 524_288;
const MAX_ITEMS = 200;
const MIN_ROWS = 20;

// Members not named here are stripped.
const envelope = z.object({
  success: z.literal(true),
  data: z.object({ memes: z.array(z.unknown()).max(MAX_ITEMS) })
});

// Control and format characters (NUL, line breaks, direction overrides, zero width) can change how
// a name reads to staff.
const UNPRINTABLE = /[\p{Cc}\p{Cf}]/u;

const meme = z.object({
  id: z.string().min(1).max(32),
  name: z
    .string()
    .transform((name) => name.normalize("NFKC").trim())
    .pipe(
      z
        .string()
        .min(1)
        .max(100)
        .refine((name) => !UNPRINTABLE.test(name))
        .refine(isAllowed)
    )
});

// A refusal quotes nothing of the reply, so its message is safe to log.
const refuse = (reason) => new Error(`trend reply refused: ${reason}`);

// Stops reading, and cancels the stream, as soon as the body is over the cap.
async function readCapped(body) {
  const chunks = [];
  let size = 0;
  for await (const chunk of body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY_BYTES) throw refuse("body too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseMemes(text) {
  try {
    return envelope.parse(JSON.parse(text)).data.memes;
  } catch {
    // A parser's own message quotes the text it could not read.
    throw refuse("unexpected shape");
  }
}

async function fetchMemes(fetchImpl) {
  const response = await fetchImpl(TRENDS_URL, {
    redirect: "error",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!response.ok) throw refuse("bad status");
  const type = response.headers.get("content-type")?.split(";")[0].trim();
  if (type?.toLowerCase() !== "application/json") throw refuse("not json");
  return parseMemes(await readCapped(response.body));
}

/**
 * The ranked names of the trending memes: `{items, dropped}`, where an item's rank is its position
 * in the reply, so a dropped one leaves its rank unused. Throws when fewer than 20 items are good.
 */
export async function fetchTrends(fetchImpl = fetch) {
  const memes = await fetchMemes(fetchImpl);
  // The store keeps one row per id, so only the first good entry of an id counts.
  const ids = new Set();
  const items = memes.flatMap((entry, index) => {
    const { success, data } = meme.safeParse(entry);
    if (!success || ids.has(data.id)) return [];
    ids.add(data.id);
    return [{ imgflipId: data.id, name: data.name, rank: index + 1 }];
  });
  if (items.length < MIN_ROWS) throw refuse("too few items");
  return { items, dropped: memes.length - items.length };
}
