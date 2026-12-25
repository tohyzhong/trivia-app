import cron from "node-cron";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DailyAttempt from "../models/DailyAttempt.js";
import { ensurePuzzle } from "../game/daily.js";
import DailyPuzzle from "../models/DailyPuzzle.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Picture from "../models/Picture.js";
import runSchedulers, { prepareDaily } from "../utils/tasks.js";
import {
  TODAY,
  account,
  guess,
  guest,
  makeToday,
  on,
  poolQuestion,
  puzzle,
  restoreDay,
  stage
} from "./helpers/daily.js";

beforeEach(() => on(TODAY));
afterEach(restoreDay);

const playing = {
  date: TODAY,
  number: 123,
  status: "playing",
  guesses: [],
  stage: 1
};

describe("reading today's puzzle", () => {
  it("shows an account an untouched puzzle and its record, without the answer", async () => {
    await poolQuestion();
    await makeToday();

    const res = await puzzle(await account());

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ...playing,
      daily: { streak: 0, best: 0, played: 0, won: 0, dist: [0, 0, 0, 0, 0, 0] }
    });
  });

  it("shows a guest the same puzzle without a record", async () => {
    await poolQuestion();
    await makeToday();

    const res = await puzzle(await guest(), TODAY);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(playing);
  });

  it("answers 503 and makes nothing while the puzzle of today is missing", async () => {
    await poolQuestion();

    const res = await puzzle(await account());

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ message: "No puzzle today." });
    expect(await DailyPuzzle.countDocuments()).toBe(0);
  });

  it("stores no play before the first guess, of today or a past day", async () => {
    await poolQuestion();
    await poolQuestion({ answer: "Doge", width: 41 });
    await makeToday();
    on("2027-04-22");
    await makeToday();
    const player = await account();

    const replies = [
      await puzzle(player),
      await puzzle(player, TODAY),
      await stage(player, 1)
    ];

    expect(replies.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await DailyAttempt.countDocuments()).toBe(0);
  });

  it("lets two first guesses at once make the one missing puzzle", async () => {
    await poolQuestion();
    await poolQuestion({ answer: "Doge", width: 41 });
    const players = [await account(), await account()];

    const replies = await Promise.all(players.map((p) => guess(p, "NPC")));

    expect(replies.map((r) => r.status)).toEqual([200, 200]);
    expect(await DailyPuzzle.countDocuments({ date: TODAY })).toBe(1);
  });

  it("has none when no picture question can be used", async () => {
    await poolQuestion({ approved: false });
    await prepareDaily();
    const player = await account();

    const replies = [await puzzle(player), await guess(player, "NPC")];

    expect(replies.map((r) => r.status)).toEqual([503, 503]);
  });
});

describe("which day may be asked for", () => {
  it.each(["2027-04-22", "2026-02-30", "abc", "2026-12-19", "2027-04-19"])(
    "answers 404 for %s, which is tomorrow, no day, before puzzle #1 or never made",
    async (date) => {
      await poolQuestion();

      const res = await puzzle(await account(), date);

      expect(res.status).toBe(404);
      expect(await DailyPuzzle.countDocuments()).toBe(0);
    }
  );

  it("lets a guest ask for today only", async () => {
    await poolQuestion();

    const res = await puzzle(await guest(), "2027-04-20");

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      message: "Create an account to play past puzzles."
    });
  });

  it.each([
    ["an unverified account", { verified: false }],
    ["a game-banned account", { gameBan: true }]
  ])("refuses %s", async (_, fields) => {
    await poolQuestion();

    expect((await puzzle(await account(fields))).status).toBe(403);
  });
});

describe("the question of the day", () => {
  const made = (date, question) =>
    DailyPuzzle.create({
      date,
      questionId: question._id,
      picture: question.question,
      stages: Array(6).fill(Buffer.from("stage"))
    });
  const chosen = async () =>
    String((await DailyPuzzle.findOne({ date: TODAY }).lean()).questionId);

  it("is the one used longest ago once every picture was used within 180 days", async () => {
    const pool = [];
    for (const [width, answer] of [
      [40, "Doge"],
      [41, "NPC"],
      [42, "Wojak"]
    ])
      pool.push(await poolQuestion({ width, answer }));
    await made("2027-03-01", pool[0]);
    await made("2027-01-11", pool[1]);
    await made("2027-04-20", pool[2]);

    await makeToday();

    expect(await chosen()).toBe(String(pool[1]._id));
  });

  it("is not another picture of a recent answer while another answer is unused", async () => {
    const used = await poolQuestion();
    await poolQuestion({ width: 41 });
    const fresh = await poolQuestion({ answer: "Doge", width: 42 });
    await made("2027-04-20", used);
    // No swaps in the shuffle, so the other picture of the recent answer comes before the unused one.
    vi.spyOn(Math, "random").mockReturnValue(0.999);

    await makeToday();

    expect(await chosen()).toBe(String(fresh._id));
  });

  it("takes the answer used longest ago, not an unused picture of a recent one, and says so", async () => {
    const used = await poolQuestion();
    await poolQuestion({ width: 41 });
    const oldest = await poolQuestion({ answer: "Doge", width: 42 });
    await made("2027-04-20", used);
    await made("2027-01-11", oldest);
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});

    await makeToday();

    expect(await chosen()).toBe(String(oldest._id));
    expect(log).toHaveBeenCalledWith(
      "Daily puzzle: every answer in the pool was used in the last 180 days, so one is repeated."
    );
  });

  it("counts the puzzle of a deleted question against no answer", async () => {
    const unused = await poolQuestion({ answer: "undefined" });
    const recent = await poolQuestion({ answer: "Doge", width: 41 });
    const deleted = await poolQuestion({ width: 42 });
    await made("2027-04-19", recent);
    await made("2027-04-20", deleted);
    await KnowledgeQuestion.deleteOne({ _id: deleted._id });
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});

    await makeToday();

    expect(await chosen()).toBe(String(unused._id));
    expect(log).not.toHaveBeenCalled();
  });

  it("is never a question without an uploaded picture", async () => {
    await poolQuestion({ question: "What is this meme?" });
    await poolQuestion({
      question: "https://i.redd.it/vlflelx8hp6e1.jpg",
      width: 41
    });

    expect(await makeToday()).toBeNull();
  });
});

describe("the scheduled step", () => {
  const made = async () =>
    (await DailyPuzzle.find().sort({ date: 1 }).lean()).map(({ date }) => date);
  const BOTH = [TODAY, "2027-04-22"];

  function scheduled() {
    const schedule = vi.spyOn(cron, "schedule").mockReturnValue(undefined);
    const started = runSchedulers();
    const [, job] = schedule.mock.calls.find(
      ([when]) => when === "*/5 * * * *"
    );
    return { started, job };
  }

  it("makes the puzzles of today and tomorrow at start-up", async () => {
    await poolQuestion();

    await scheduled().started;

    expect(await made()).toEqual(BOTH);
  });

  it("says at start-up how many distinct answers the pool has", async () => {
    await poolQuestion();
    await poolQuestion({ answer: "giga chad", width: 41 });
    await poolQuestion({ answer: "Doge", width: 42 });
    const log = vi.spyOn(console, "info").mockImplementation(() => {});

    await scheduled().started;

    expect(log).toHaveBeenCalledWith(
      "Daily puzzle pool: 2 distinct answers; 180 are needed for none to repeat within 180 days."
    );
  });

  it("makes the next day's puzzle at the first check of a day", async () => {
    await poolQuestion();
    const { started, job } = scheduled();
    await started;
    on("2027-04-22", "00:00:00");

    await job();

    expect(await made()).toEqual([...BOTH, "2027-04-23"]);
  });

  it("builds a day once for callers that ask at once", async () => {
    await poolQuestion();
    const read = vi.spyOn(Picture, "findById");

    const puzzles = await Promise.all([1, 2, 3].map(() => ensurePuzzle(TODAY)));

    expect(read).toHaveBeenCalledTimes(1);
    expect(puzzles.map(({ date }) => date)).toEqual([TODAY, TODAY, TODAY]);
  });

  it("builds again after a build that failed", async () => {
    await poolQuestion();
    vi.spyOn(Picture, "findById").mockRejectedValueOnce(new Error("down"));

    await expect(ensurePuzzle(TODAY)).rejects.toThrow("down");

    expect(await ensurePuzzle(TODAY)).toMatchObject({ date: TODAY });
  });

  it("keeps the puzzle another instance stored while this one was building", async () => {
    await poolQuestion();
    let theirs;
    const real = Picture.findById.bind(Picture);
    vi.spyOn(Picture, "findById").mockImplementationOnce(async (id) => {
      // Added after this build's pick, so the two cannot have picked the same one.
      theirs = await poolQuestion({ answer: "Doge", width: 41 });
      await DailyPuzzle.create({
        date: TODAY,
        questionId: theirs._id,
        picture: theirs.question,
        stages: Array(6).fill(Buffer.from("stage"))
      });
      return real(id);
    });

    const puzzle = await ensurePuzzle(TODAY);

    expect(puzzle.questionId).toEqual(theirs._id);
    expect(await made()).toEqual([TODAY]);
  });

  it("reads the stored puzzle when its own insert loses the unique date", async () => {
    await poolQuestion();
    let theirs;
    vi.spyOn(DailyPuzzle, "findOneAndUpdate").mockImplementationOnce(() => ({
      lean: async () => {
        const other = await poolQuestion({ answer: "Doge", width: 41 });
        theirs = await DailyPuzzle.create({
          date: TODAY,
          questionId: other._id,
          picture: other.question,
          stages: Array(6).fill(Buffer.from("stage"))
        });
        throw Object.assign(new Error("E11000 duplicate key error"), {
          code: 11000
        });
      }
    }));

    const puzzle = await ensurePuzzle(TODAY);

    expect(puzzle.questionId).toEqual(theirs.questionId);
    expect(await made()).toEqual([TODAY]);
  });

  it("gives up on an insert that fails for another reason", async () => {
    await poolQuestion();
    vi.spyOn(DailyPuzzle, "findOneAndUpdate").mockImplementationOnce(() => ({
      lean: async () => {
        throw Object.assign(new Error("down"), { code: 121 });
      }
    }));

    await expect(ensurePuzzle(TODAY)).rejects.toThrow("down");
  });

  it("makes what a failed build left out at the next check, five minutes on", async () => {
    await poolQuestion();
    vi.spyOn(Picture, "findById").mockRejectedValueOnce(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { started, job } = scheduled();
    await started;
    const afterTheFailure = await made();

    await job();

    expect(afterTheFailure).toEqual([]);
    expect(await made()).toEqual(BOTH);
  });

  it("makes nothing for a day before the first puzzle", async () => {
    await poolQuestion();
    on("2026-12-18");
    await prepareDaily();
    const twoDaysBefore = await made();

    on("2026-12-19");
    await prepareDaily();

    expect(twoDaysBefore).toEqual([]);
    expect(await made()).toEqual(["2026-12-20"]);
  });

  it("only logs a failure", async () => {
    await poolQuestion();
    vi.spyOn(DailyPuzzle, "findOne").mockImplementation(() => {
      throw new Error("down");
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await scheduled().started;

    expect(log).toHaveBeenCalled();
  });
});
