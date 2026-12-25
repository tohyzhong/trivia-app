// The judge of Meme 20 Questions: whether the mode can be played, and the answer to one question.
import TwentyQAnswer, { MAX_STORED_ANSWERS } from "../models/TwentyQAnswer.js";
import TwentyQMeme from "../models/TwentyQMeme.js";
import { ask, jevEnabled } from "../utils/jev.js";
import { rulesetOf, sourceOf } from "./rulesets.js";
import { verdictOf } from "./twentyq.js";

// Fixed text: what a player typed reaches the judge as data in `state` and nowhere else.
const QUESTIONS = Object.freeze({
  holds: Object.freeze({
    type: "noul",
    instructions:
      "Is the statement in `question` true of the meme in `meme`? Answer only from the description"
  })
});
const CALLS_A_MINUTE = 20;

/**
 * Why a lobby with these settings cannot be played by this user, as [status, body], or null when
 * it can or the settings are of another mode.
 */
export function memeModeRefusal(gameSettings, guest) {
  if (sourceOf(rulesetOf({ gameSettings })) !== "memes") return null;
  if (guest) return [403, { message: "Meme 20 Questions needs an account." }];
  if (jevEnabled()) return null;
  return [409, { message: "Meme 20 Questions is not available right now." }];
}

async function store(meme, norm, answer) {
  // A match keeps its own copy: an answer about a meme since edited or deleted is not stored.
  if (!(await TwentyQMeme.exists({ _id: meme._id, __v: meme.__v }))) return;
  const found = { meme: meme._id, norm };
  const change = { $set: { stamp: meme.__v, answer } };
  const { matchedCount } = await TwentyQAnswer.updateOne(found, change);
  if (matchedCount) return;
  // shortcut: questions stored at once can pass the cap by a few; it only bounds growth.
  const held = await TwentyQAnswer.countDocuments({ meme: meme._id });
  if (held >= MAX_STORED_ANSWERS) return;
  await TwentyQAnswer.updateOne(found, change, { upsert: true });
}

// The judge is told the description alone: told the name, it would give it away a question at a
// time and the guess limit would mean nothing.
async function callJudge({ description }, text, username) {
  const reply = await ask({
    state: { meme: { description }, question: text },
    questions: QUESTIONS,
    scope: {
      key: `twentyq:${username}`,
      limit: CALLS_A_MINUTE,
      windowMs: 60_000,
      maxChars: Math.max(text.length, description.length),
      user: username
    }
  });
  const holds = reply.ok && reply.answers.holds;
  return holds && holds.type === "noul" ? verdictOf(holds.noul) : null;
}

// A stored answer comes back at once, which tells a player the question was asked of this meme
// before: a stated limit. So is this: a match that started before an edit finds no row of its
// copy's stamp and pays for each question.
/**
 * "yes", "no" or "can't tell" for `text` about `meme`, from the store when this meme as it is now
 * was asked the same, else from the judge; null when the judge gave no verdict.
 */
export async function answerTo({ meme, text, norm, username }) {
  const stored = await TwentyQAnswer.findOne({ meme: meme._id, norm }).lean();
  if (stored?.stamp === meme.__v) return stored.answer;
  const answer = await callJudge(meme, text, username);
  // "can't tell" may be a hiccup of the model, so it is asked again next time.
  if (answer && answer !== "can't tell")
    await store(meme, norm, answer).catch((error) =>
      console.error("Could not store a judged answer", error)
    );
  return answer;
}
