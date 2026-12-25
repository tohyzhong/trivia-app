import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { purgeRetiredQuestions, removeQuestion } from "../game/questionBank.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import DailyAttempt from "../models/DailyAttempt.js";
import DailyPuzzle from "../models/DailyPuzzle.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Profile from "../models/Profile.js";
import {
  TODAY,
  account,
  guess,
  makeToday,
  on,
  poolQuestion,
  puzzle,
  restoreDay,
  signedInAgain,
  stage
} from "./helpers/daily.js";
import { storedPicture, webp } from "./helpers/pictures.js";
import { RIGHTS } from "./helpers/rights.js";
import { PAGE_ORIGIN, request } from "./helpers/testApp.js";
import { prepareDaily } from "../utils/tasks.js";
import { ensurePuzzle } from "../game/daily.js";

let question;
beforeEach(async () => {
  on(TODAY);
  question = await poolQuestion();
});
afterEach(restoreDay);

const update = (change) =>
  KnowledgeQuestion.updateOne({ _id: question._id }, change);

// What can happen to a puzzle's question after its puzzle was made.
const WITHDRAWALS = [
  ["deleted", () => KnowledgeQuestion.deleteOne({ _id: question._id })],
  ["retired", () => update({ retired: true })],
  ["unapproved", () => update({ approved: false })],
  [
    "given another picture",
    async () => update({ question: await storedPicture(webp(50, 30)) })
  ]
];

describe.each(WITHDRAWALS)("a puzzle whose question was %s", (_, withdraw) => {
  it("takes no guess and shows no stage, to a player in the middle of it", async () => {
    const player = await account();
    await guess(player, "NPC");

    await withdraw();
    const replies = [
      await puzzle(player),
      await guess(player, "Gigachad"),
      await stage(player, 1)
    ];

    for (const res of replies) {
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ message: "No puzzle today." });
    }
    const play = await DailyAttempt.findOne({ user: player.username }).lean();
    expect(play.guesses).toHaveLength(1);
    expect(play.status).toBe("playing");
    const profile = await Profile.findOne({ username: player.username }).lean();
    expect(profile.daily?.played).toBeUndefined();
  });

  it("is not found on a later day", async () => {
    const player = await account();
    await makeToday();
    await withdraw();

    on("2027-04-22");
    const later = signedInAgain(player);
    const replies = [
      await puzzle(later, TODAY),
      await guess(later, "Gigachad", TODAY),
      await stage(later, 1, TODAY)
    ];

    expect(replies.map((res) => res.status)).toEqual([404, 404, 404]);
  });
});

const TOMORROW = "2027-04-22";

const record = (date = TODAY) => DailyPuzzle.findOne({ date }).lean();

const remove = (type = "knowledge") =>
  removeQuestion(
    type,
    { _id: question._id },
    { id: "req-1", user: { username: "mod", role: "admin" } },
    { action: "question_delete", target: `${type}:${question._id}` }
  );

const another = () => poolQuestion({ answer: "Doge", width: 41 });

const purge = async () => {
  await update({ retired: true });
  await purgeRetiredQuestions();
};

const replacePicture = async (picture) => {
  const moderator = await account({ role: "admin" });
  return request
    .put(`/api/questions/update-knowledge/${question._id}`)
    .set("Origin", PAGE_ORIGIN)
    .set("Cookie", moderator.cookie)
    .send({
      question: picture ?? (await storedPicture(webp(50, 30))),
      correctOption: "Gigachad",
      difficulty: 1,
      rights: RIGHTS
    });
};

describe("a withdrawn puzzle", () => {
  const gone = { message: "No puzzle today." };

  it("stays withdrawn when its question gets the same picture again", async () => {
    const player = await account();
    await makeToday();

    await replacePicture();
    await replacePicture(await storedPicture(webp(40, 30)));
    const replies = [await puzzle(player), await stage(player, 1)];

    const now = await KnowledgeQuestion.findById(question._id).lean();
    expect(now.question).toBe(question.question);
    expect(replies.map((res) => res.status)).toEqual([503, 503]);
    expect(replies.map((res) => res.body)).toEqual([gone, gone]);
  });

  // The stage route reads the player's play between its two reads of the puzzle.
  it.each([
    ["is taken down", () => remove()],
    ["is deleted", () => DailyPuzzle.deleteMany()]
  ])(
    "sends no stage when the puzzle %s between the two reads",
    async (_, happen) => {
      const player = await account();
      await makeToday();
      vi.spyOn(DailyAttempt, "findOne").mockReturnValueOnce({
        lean: async () => {
          await happen();
          return null;
        }
      });

      const res = await stage(player, 1);

      expect(res.status).toBe(503);
      expect(res.body).toEqual(gone);
    }
  );
});

// The bytes of a picture that is taken down do not stay in the puzzles made from it.
describe("taking a question down", () => {
  it("empties today's puzzle and keeps it, so no other takes its place", async () => {
    const player = await account();
    await guess(player, "NPC");
    await poolQuestion({ answer: "Doge", width: 41 });
    const plays = await DailyAttempt.find().lean();

    await remove();
    const emptied = (await record()).stages;
    await prepareDaily();
    const replies = [
      await puzzle(player),
      await guess(player, "Gigachad"),
      await stage(player, 1)
    ];

    expect(emptied).toEqual([]);
    expect(replies.map((res) => res.status)).toEqual([503, 503, 503]);
    expect(await record()).toMatchObject({
      questionId: question._id,
      stages: []
    });
    expect(await DailyPuzzle.countDocuments({ date: TODAY })).toBe(1);
    expect(await DailyAttempt.find().lean()).toEqual(plays);
  });

  // Real ids do not collide: a shared one shows that the kind of question decides, not the id.
  it.each([
    ["removed", () => remove("classic")],
    [
      "purged",
      async () => {
        await ClassicQuestion.updateOne(
          { _id: question._id },
          { retired: true }
        );
        await purgeRetiredQuestions();
      }
    ]
  ])("leaves a puzzle alone when a Classic question is %s", async (_, take) => {
    await makeToday();
    await ClassicQuestion.create({
      _id: question._id,
      question: "Which?",
      options: ["A", "B", "C", "D"],
      correctOption: 1,
      explanation: "Because."
    });

    await take();

    expect((await record()).stages).toHaveLength(6);
  });

  it("empties the puzzle of a retired question when it is purged", async () => {
    await makeToday();
    await update({ retired: true });

    await purgeRetiredQuestions();

    expect(await record()).toMatchObject({ stages: [] });
  });

  it("empties the puzzle of a picture that an edit replaces", async () => {
    await makeToday();
    const res = await replacePicture();

    expect(res.status).toBe(200);
    expect(await record()).toMatchObject({ stages: [] });
  });
});

// Until it is stored, a puzzle has no record for the removal to take.
describe("a question taken down while its puzzle is built", () => {
  // The removal lands after the pick and the stages, just before the store.
  const removedDuringBuild = () => {
    const init = DailyPuzzle.init.bind(DailyPuzzle);
    vi.spyOn(DailyPuzzle, "init").mockImplementationOnce(async () => {
      await remove();
      return init();
    });
  };

  it("leaves today's puzzle emptied and kept", async () => {
    const player = await account();
    removedDuringBuild();

    await makeToday();

    expect(await record()).toMatchObject({ stages: [], picture: "" });
    expect((await puzzle(player)).status).toBe(503);
  });

  it("deletes a coming day's puzzle, which the next step makes from another question", async () => {
    removedDuringBuild();

    await ensurePuzzle(TOMORROW);
    const taken = await record(TOMORROW);
    const other = await another();
    await ensurePuzzle(TOMORROW);

    expect(taken).toBeNull();
    expect((await record(TOMORROW)).questionId).toEqual(other._id);
  });
});

// No attempt can exist for a day that has not begun, so another puzzle carries nothing over.
describe("taking a question down before the day of its puzzle", () => {
  it.each([
    ["removed", remove],
    ["purged", purge]
  ])("gives that day another question when it is %s", async (_, take) => {
    await prepareDaily();
    const other = await another();

    await take();
    await prepareDaily();

    const next = await record(TOMORROW);
    expect(next.questionId).toEqual(other._id);
    expect(next.stages).toHaveLength(6);
    expect(await record()).toMatchObject({
      questionId: question._id,
      stages: []
    });
  });

  it("makes that day's puzzle again from the picture an edit puts in", async () => {
    await prepareDaily();
    const picture = await storedPicture(webp(50, 30));

    await replacePicture(picture);
    await prepareDaily();

    const next = await record(TOMORROW);
    expect(next.picture).toBe(picture);
    expect(next.stages).toHaveLength(6);
  });

  it("leaves that day without a puzzle when the pool has no other question", async () => {
    const player = await account();
    await prepareDaily();

    await remove();
    await prepareDaily();
    const made = await record(TOMORROW);
    on(TOMORROW);
    const res = await puzzle(signedInAgain(player));

    expect(made).toBeNull();
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ message: "No puzzle today." });
  });

  it("replaces no day that has begun when the step runs after midnight", async () => {
    await prepareDaily();
    const other = await another();

    on(TODAY, "23:59:59");
    await remove();
    on(TOMORROW, "00:00:01");
    await prepareDaily();

    expect(await record()).toMatchObject({
      questionId: question._id,
      stages: []
    });
    expect((await record(TOMORROW)).questionId).toEqual(other._id);
  });

  it("keeps the record of a day from its first second", async () => {
    await prepareDaily();
    await another();

    on(TOMORROW, "00:00:00");
    await remove();
    await prepareDaily();

    expect(await record(TOMORROW)).toMatchObject({
      questionId: question._id,
      stages: []
    });
  });
});
