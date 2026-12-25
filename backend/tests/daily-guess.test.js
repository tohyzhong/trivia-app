import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DailyAttempt from "../models/DailyAttempt.js";
import Picture from "../models/Picture.js";
import Profile from "../models/Profile.js";
import { BLOCKED_MESSAGE } from "../utils/textSafety.js";
import { concurrently } from "./helpers/concurrently.js";
import {
  TODAY,
  account,
  guess,
  guest,
  makeToday,
  on,
  poolQuestion,
  restoreDay,
  signedInAgain,
  stage
} from "./helpers/daily.js";

beforeEach(async () => {
  on(TODAY);
  await poolQuestion();
  await makeToday();
});
afterEach(restoreDay);

const stored = (player) =>
  DailyAttempt.findOne({ user: player.username }).lean();

async function guessAll(player, texts) {
  let res;
  for (const text of texts) res = await guess(player, text);
  return res;
}
const WRONG = ["NPC", "Doge", "Wojak", "Pepe", "Stonks", "Harold"];

// Holds the first `count` reads of a play until all of them have read it.
function readTogether(count) {
  const plays = DailyAttempt.collection;
  const real = plays.findOneAndUpdate.bind(plays);
  let left = count;
  let release;
  const all = new Promise((resolve) => (release = resolve));
  vi.spyOn(plays, "findOneAndUpdate").mockImplementation(async (...args) => {
    const result = await real(...args);
    if (args[1].$setOnInsert) {
      if (--left === 0) release();
      await all;
    }
    return result;
  });
}

describe("guessing", () => {
  it("shows no answer while playing, and opens the next stage", async () => {
    const res = await guess(await account(), "NPC");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "playing",
      guesses: [{ text: "NPC", near: false }],
      stage: 2
    });
    expect(res.body).not.toHaveProperty("answer");
    expect(res.body).not.toHaveProperty("share");
    expect(res.text).not.toContain("Gigachad");
  });

  it("marks a near miss, which does not win, and takes another spelling of the answer", async () => {
    const player = await account();
    await guess(player, "NPC");

    const near = await guess(player, "Gigachat");
    const won = await guess(player, "giga chad");

    expect(near.body.status).toBe("playing");
    expect(near.body.guesses[1]).toEqual({ text: "Gigachat", near: true });
    expect(won.body).toMatchObject({
      status: "won",
      stage: 6,
      answer: "Gigachad",
      share: "Rizz Daily #123 3/6\n🟥🟥🟩"
    });
  });

  it("is lost at the sixth wrong guess, and takes no seventh", async () => {
    const player = await account();

    const sixth = await guessAll(player, WRONG);
    const seventh = await guess(player, "Gigachad");

    expect(sixth.body).toMatchObject({
      status: "lost",
      answer: "Gigachad",
      share: "Rizz Daily #123 X/6\n🟥🟥🟥🟥🟥🟥"
    });
    expect(seventh.status).toBe(409);
    expect((await stored(player)).guesses).toHaveLength(6);
  });

  it("stores one of six guesses sent at once, and fills to six one by one", async () => {
    const player = await account();
    readTogether(6);

    const together = await concurrently(6, (i) => guess(player, WRONG[i]));
    vi.restoreAllMocks();

    expect(together.map((r) => r.status).sort()).toEqual([
      200, 409, 409, 409, 409, 409
    ]);
    expect((await stored(player)).guesses).toHaveLength(1);
    const sixth = await guessAll(player, WRONG.slice(1));
    expect(sixth.body.status).toBe("lost");
    expect((await guess(player, "NPC")).status).toBe(409);
    expect((await stored(player)).guesses).toHaveLength(6);
  });

  it.each([
    ["an empty guess", "   "],
    ["101 characters", "a".repeat(101)],
    ["a number", 7]
  ])("refuses %s", async (_, text) => {
    const player = await account();

    const res = await guess(player, text);

    expect(res.status).toBe(400);
    expect(await stored(player)).toBeNull();
  });

  it("refuses a blocked word", async () => {
    const res = await guess(await account(), "kike");

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(BLOCKED_MESSAGE);
  });
});

describe("the stage pictures", () => {
  it("opens one more stage than there are wrong guesses", async () => {
    const player = await account();
    await guess(player, "NPC");

    const second = await stage(player, 2);

    expect(second.status).toBe(200);
    expect(second.headers["content-type"]).toBe("image/webp");
    expect(second.headers["cache-control"]).toBe("private, no-store");
    // The website is another origin and shows it in an image element.
    expect(second.headers["cross-origin-resource-policy"]).toBe("cross-origin");
    expect((await stage(player, 3)).status).toBe(403);
  });

  it("never shows the sixth while playing, and shows the stored picture after", async () => {
    const player = await account();
    await guessAll(player, WRONG.slice(0, 5));

    const fifth = await stage(player, 5);
    const early = await stage(player, 6);
    await guess(player, WRONG[5]);
    const late = await stage(player, 6);

    expect([fifth.status, early.status, late.status]).toEqual([200, 403, 200]);
    const [picture] = await Picture.find().lean();
    expect(late.body.equals(Buffer.from(picture.bytes.buffer))).toBe(true);
  });

  it.each(["0", "7", "1.5", "x"])("has no stage %s", async (n) => {
    expect((await stage(await account(), n)).status).toBe(404);
  });
});

describe("what a finished puzzle stores", () => {
  const worth = (correct) => ({
    key: "daily:2027-04-21",
    answered: 1,
    total: 1,
    correct
  });

  it("notes what a solved puzzle of the day is worth, for an account", async () => {
    const player = await account();

    await guess(player, "Gigachad");

    const play = await stored(player);
    expect(play.xp).toEqual(worth(1));
    expect(play.doneAt).toEqual(new Date("2027-04-21T12:00:00.000Z"));
    expect(play).not.toHaveProperty("expireAt");
  });

  it("notes no correct answer for a lost one", async () => {
    const player = await account();

    await guessAll(player, WRONG);

    expect((await stored(player)).xp).toEqual(worth(0));
  });

  it("notes nothing for a past day", async () => {
    const player = await account();
    on("2027-04-22");
    const later = signedInAgain(player);

    const res = await guess(later, "Gigachad", TODAY);

    expect(res.body.status).toBe("won");
    expect(await stored(later)).not.toHaveProperty("xp");
  });

  it("gives a guest the text to share, keeps the play two days and writes no profile", async () => {
    const visitor = await guest();

    const res = await guess(visitor, "Gigachad");

    expect(res.body.share).toBe("Rizz Daily #123 1/6\n🟩");
    expect(res.body).not.toHaveProperty("daily");
    const play = await stored(visitor);
    expect(play.expireAt).toEqual(new Date("2027-04-23T12:00:00.000Z"));
    expect(play).not.toHaveProperty("xp");
    expect(await Profile.exists({ username: visitor.username })).toBeNull();
  });
});
