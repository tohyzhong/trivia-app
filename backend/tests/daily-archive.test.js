import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import DailyPuzzle from "../models/DailyPuzzle.js";
import {
  TODAY,
  account,
  archive,
  guess,
  guest,
  on,
  poolQuestion,
  puzzle,
  restoreDay,
  stage
} from "./helpers/daily.js";

let question;
// Today's puzzle has its own answer, so that no past day is held back for it.
let todays;
beforeEach(async () => {
  on(TODAY);
  question = await poolQuestion();
  todays = await poolQuestion({ answer: "Doge", width: 41 });
});
afterEach(restoreDay);

// The stored puzzles of past days, as the days they were played on left them.
const madeFor = (...dates) =>
  DailyPuzzle.create(
    dates.map((date) => {
      const of = date === TODAY ? todays : question;
      return {
        date,
        questionId: of._id,
        picture: of.question,
        stages: Array(6).fill(Buffer.from("stage"))
      };
    })
  );

const row = (date, number, status = null, guesses = 0) => ({
  date,
  number,
  status,
  guesses
});

describe("the archive", () => {
  it("lists past puzzles newest first with the player's own results, not today's", async () => {
    await madeFor("2027-04-18", "2027-04-19", "2027-04-20", TODAY);
    const player = await account();
    await guess(player, "NPC", "2027-04-20");
    await guess(player, "Gigachad", "2027-04-20");
    await guess(player, "NPC", "2027-04-18");

    const res = await archive(player);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      puzzles: [
        row("2027-04-20", 122, "won", 2),
        row("2027-04-19", 121),
        row("2027-04-18", 120, "playing", 1)
      ],
      before: null
    });
  });

  it("pages back from a date, a given number at a time", async () => {
    await madeFor("2027-04-17", "2027-04-18", "2027-04-19", "2027-04-20");
    const player = await account();

    const first = await archive(player, "?limit=2");
    const second = await archive(player, "?limit=2&before=2027-04-19");

    expect(first.body).toEqual({
      puzzles: [row("2027-04-20", 122), row("2027-04-19", 121)],
      before: "2027-04-19"
    });
    expect(second.body).toEqual({
      puzzles: [row("2027-04-18", 120), row("2027-04-17", 119)],
      before: null
    });
  });

  // A difference would point at the day that shares today's answer.
  it("shows a past day with today's answer as any other", async () => {
    const twin = await poolQuestion({ answer: "d o g e", width: 42 });
    await madeFor("2027-04-19", TODAY);
    await DailyPuzzle.create({
      date: "2027-04-20",
      questionId: twin._id,
      picture: twin.question,
      stages: Array(6).fill(Buffer.from("stage"))
    });
    const player = await account();
    await guess(player, "NPC");

    const { puzzles } = (await archive(player)).body;
    const [same, other] = await Promise.all(
      ["2027-04-20", "2027-04-19"].map(async (date) => {
        const day = await puzzle(player, date);
        return {
          status: day.status,
          body: { ...day.body, date: null, number: null },
          stage: (await stage(player, 1, date)).status
        };
      })
    );

    expect(puzzles).toEqual([row("2027-04-20", 122), row("2027-04-19", 121)]);
    expect(same.status).toBe(200);
    expect(same).toEqual(other);
  });

  it("fills a page past the days it has to leave out", async () => {
    await madeFor("2027-04-16", "2027-04-17");
    for (const date of ["2027-04-18", "2027-04-19", "2027-04-20"])
      await DailyPuzzle.create({
        date,
        questionId: new mongoose.Types.ObjectId(),
        picture: question.question,
        stages: []
      });

    const res = await archive(await account(), "?limit=2");

    expect(res.body).toEqual({
      puzzles: [row("2027-04-17", 119), row("2027-04-16", 118)],
      before: null
    });
  });

  it("lists nothing before the first puzzle or without one", async () => {
    await madeFor("2026-12-19");

    const res = await archive(await account());

    expect(res.body).toEqual({ puzzles: [], before: null });
  });

  it("leaves out a day whose question is gone", async () => {
    await madeFor("2027-04-20");
    await DailyPuzzle.create({
      date: "2027-04-19",
      questionId: new mongoose.Types.ObjectId(),
      picture: question.question,
      stages: Array(6).fill(Buffer.from("stage"))
    });

    const res = await archive(await account());

    expect(res.body.puzzles).toEqual([row("2027-04-20", 122)]);
  });

  it("is for accounts only", async () => {
    const res = await archive(await guest());

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      message: "Create an account to play past puzzles."
    });
  });

  it.each(["?limit=0", "?limit=31", "?before=2026-02-30", "?before=abc"])(
    "refuses %s",
    async (query) => {
      expect((await archive(await account(), query)).status).toBe(400);
    }
  );
});
