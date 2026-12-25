import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Profile from "../models/Profile.js";
import { prepareDaily } from "../utils/tasks.js";
import {
  account,
  guess,
  makeToday,
  on,
  poolQuestion,
  puzzle,
  restoreDay,
  signedInAgain
} from "./helpers/daily.js";

// A Monday.
const MONDAY = "2027-04-19";

beforeEach(async () => {
  on(MONDAY);
  await poolQuestion();
});
afterEach(restoreDay);

const record = async ({ username }) =>
  (await Profile.findOne({ username }, "daily").lean()).daily;

const WRONG = ["NPC", "Doge", "Wojak", "Pepe", "Stonks", "Harold"];

// Moves to `date`, opens that day's puzzle and sends the guesses; answers the last reply.
async function play(player, date, texts) {
  on(date);
  await makeToday();
  const now = signedInAgain(player);
  let res = await puzzle(now);
  for (const text of texts) res = await guess(now, text, date);
  return res.body;
}
const win = (player, date) => play(player, date, ["Gigachad"]);

describe("the streak", () => {
  it("grows day by day, restarts after a missed day and ends on a loss", async () => {
    const player = await account();

    const monday = await win(player, MONDAY);
    const tuesday = await win(player, "2027-04-20");
    // Wednesday is not played.
    const waiting = await play(player, "2027-04-22", []);
    const thursday = await win(player, "2027-04-22");
    const friday = await play(player, "2027-04-23", WRONG);

    expect(monday.daily.streak).toBe(1);
    expect(tuesday.daily.streak).toBe(2);
    expect(waiting.daily.streak).toBe(0);
    expect(thursday.daily).toMatchObject({ streak: 1, best: 2 });
    expect(friday.daily).toEqual({
      streak: 0,
      best: 2,
      played: 4,
      won: 3,
      dist: [3, 0, 0, 0, 0, 0]
    });
  });

  it("counts a win under the number of guesses it took", async () => {
    const res = await play(await account(), MONDAY, [
      "NPC",
      "Doge",
      "Gigachad"
    ]);

    expect(res.daily.dist).toEqual([0, 0, 1, 0, 0, 0]);
  });

  // The server stops between the two writes: the play is finished, the record is not.
  async function loseTheCount(player, texts) {
    vi.spyOn(Profile, "updateOne").mockRejectedValueOnce(new Error("stopped"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const replies = [];
    for (const text of texts) replies.push(await guess(player, text, MONDAY));
    vi.restoreAllMocks();
    // The player still gets the answer and the text to share.
    expect(replies.at(-1).status).toBe(200);
    expect(replies.at(-1).body).toMatchObject({
      answer: "Gigachad",
      share: expect.stringContaining("Rizz Daily #")
    });
    expect((await record(player))?.played).toBeUndefined();
  }

  it.each([
    ["won", ["Gigachad"]],
    ["lost", WRONG]
  ])(
    "counts a %s puzzle whose count was lost at the next guess, not at a read",
    async (status, texts) => {
      await makeToday();
      const player = await account();
      await loseTheCount(player, texts);

      await puzzle(player);
      expect((await record(player))?.played).toBeUndefined();
      const again = await guess(player, "NPC", MONDAY);
      await guess(player, "NPC", MONDAY);

      expect(again.status).toBe(409);
      expect(await record(player)).toMatchObject({
        played: 1,
        streak: status === "won" ? 1 : 0
      });
    }
  );

  it("counts a lost count before the next day's puzzle, so the streak holds", async () => {
    await makeToday();
    const player = await account();
    await loseTheCount(player, ["Gigachad"]);

    const tuesday = await win(player, "2027-04-20");

    expect(tuesday.daily).toMatchObject({ streak: 2, played: 2, won: 2 });
  });

  it("counts a lost count once in the scheduled step", async () => {
    await makeToday();
    const player = await account();
    await loseTheCount(player, ["Gigachad"]);

    await prepareDaily();
    await prepareDaily();

    expect(await record(player)).toMatchObject({ played: 1, streak: 1 });
  });

  it("is left alone by a puzzle of a past day", async () => {
    const player = await account();
    await win(player, MONDAY);
    await play(player, "2027-04-20", []);
    on("2027-04-21");
    const now = signedInAgain(player);

    const res = await guess(now, "Gigachad", "2027-04-20");

    expect(res.body.status).toBe("won");
    expect(res.body.daily).toMatchObject({ played: 1, won: 1 });
    expect(await record(player)).toMatchObject({
      streak: 1,
      lastWonDate: MONDAY
    });
  });
});
