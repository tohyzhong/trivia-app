// Set-up shared by the daily puzzle suites: a fixed day, a pool question and the calls of a player.
import { vi } from "vitest";
import { dayOf, ensurePuzzle } from "../../game/daily.js";
import KnowledgeQuestion from "../../models/KnowledgeQuestion.js";
import { storedPicture, webp } from "./pictures.js";
import { request } from "./testApp.js";
import { cookieFor, createUser, guestSession } from "./users.js";

export const EPOCH = "2026-12-20";
// A Wednesday, puzzle #123 when the first one was on EPOCH.
export const TODAY = "2027-04-21";

/** Fakes the clock to noon UTC of `date`, and names the first puzzle's day. */
export function on(date, time = "12:00:00") {
  vi.stubEnv("DAILY_EPOCH", EPOCH);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${date}T${time}.000Z`));
}

export function restoreDay() {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
}

/** A playable question with an uploaded picture of its own; `width` tells two pictures apart. */
export async function poolQuestion({
  answer = "Gigachad",
  width = 40,
  ...fields
} = {}) {
  return KnowledgeQuestion.create({
    question: await storedPicture(webp(width, 30)),
    correctOption: answer,
    difficulty: 1,
    approved: true,
    ...fields
  });
}

/** The puzzle of the faked day, made as the scheduled step makes it ahead of the requests. */
export const makeToday = () => ensurePuzzle(dayOf(Date.now()));

export const account = (fields) => createUser(fields);
export const guest = () => guestSession(request);

/** The same account with a session signed now, for a test that moved the clock by a day. */
export const signedInAgain = (player) => ({
  ...player,
  cookie: cookieFor(player.user)
});

const get = (player, path) =>
  request.get(`/api/daily/${path}`).set("Cookie", player.cookie);

export const puzzle = (player, date = "today") => get(player, date);
export const stage = (player, n, date = TODAY) =>
  get(player, `${date}/stage/${n}`);
export const archive = (player, query = "") => get(player, `archive${query}`);
export const guess = (player, text, date = TODAY) =>
  request
    .post(`/api/daily/${date}/guess`)
    .set("Cookie", player.cookie)
    .send({ text });
