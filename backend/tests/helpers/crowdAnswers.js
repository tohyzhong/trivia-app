import { normalizeAnswer } from "../../game/rules.js";
import CrowdAnswer from "../../models/CrowdAnswer.js";
import Prompt from "../../models/Prompt.js";
import User from "../../models/User.js";

export const CATS = [
  "Grumpy Cat",
  "Keyboard Cat",
  "Nyan Cat",
  "Pusheen",
  "Maru"
];

// Every tier starts wrong, so each expected one is a change the job made.
export const WRONG = ["krillion", "krillion", "krillion", "krillion", "common"];

export const seedPrompt = (fields = {}) =>
  Prompt.create({
    question: "Name a cat meme",
    approved: true,
    answers: CATS.map((name, i) => ({ name, tier: WRONG[i] })),
    ...fields
  });

let accounts = 0;

// One stored answer each from `count` new accounts; `answer` null is an unlisted one.
export async function answered(prompt, answer, count, account = {}) {
  const users = Array.from({ length: count }, () => {
    const username = `voter${++accounts}`;
    return {
      username,
      email: `${username}@example.test`,
      password: "not a sign-in",
      verified: true,
      ...account
    };
  });
  await User.insertMany(users);
  await CrowdAnswer.insertMany(
    users.map(({ username }) => ({
      prompt: prompt._id,
      user: username,
      answer,
      at: new Date()
    }))
  );
}

// One stored unlisted answer each from `count` new accounts, typed as `text` and kept normalised,
// as the game stores what an account typed.
export async function answeredTyped(prompt, text, count, account = {}) {
  const users = Array.from({ length: count }, () => {
    const username = `voter${++accounts}`;
    return {
      username,
      email: `${username}@example.test`,
      password: "not a sign-in",
      verified: true,
      ...account
    };
  });
  await User.insertMany(users);
  await CrowdAnswer.insertMany(
    users.map(({ username }) => ({
      prompt: prompt._id,
      user: username,
      answer: null,
      text: normalizeAnswer(text),
      at: new Date()
    }))
  );
}

// `counts` answers for the listed answers in order, then `unlisted` answers that are on no list.
export async function answeredAs(prompt, counts, unlisted) {
  for (const [i, count] of counts.entries()) {
    if (count) await answered(prompt, prompt.answers[i]._id, count);
  }
  if (unlisted) await answered(prompt, null, unlisted);
}

export const tiersOf = async ({ _id }) =>
  (await Prompt.findById(_id).lean()).answers.map((answer) => answer.tier);

// 70, 20, 6, 2 and 1 of 200 counted answers: 35%, 10%, 3%, 1% and 0.5%.
export const SPREAD = [70, 20, 6, 2, 1];
export const SPREAD_UNLISTED = 101;
export const SPREAD_TIERS = [
  "common",
  "uncommon",
  "rare",
  "super_rare",
  "krillion"
];
