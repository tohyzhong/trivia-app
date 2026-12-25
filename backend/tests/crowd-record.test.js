import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { recordCrowdAnswers } from "../game/crowdRecord.js";
import AnswerTally from "../models/AnswerTally.js";
import CrowdAnswer from "../models/CrowdAnswer.js";
import User from "../models/User.js";
import { createUser } from "./helpers/users.js";

const promptDoc = () => ({
  _id: new mongoose.Types.ObjectId(),
  answers: [
    { _id: new mongoose.Types.ObjectId(), name: "Grumpy Cat", tier: "rare" }
  ]
});

// One closed round of one match on `prompt`: `typed` holds what each account typed, by username.
const closeRound = (prompt, typed) =>
  recordCrowdAnswers(
    {
      players: Object.fromEntries(Object.keys(typed).map((user) => [user, {}])),
      gameState: {
        round: 1,
        promptDocs: [prompt],
        answers: Object.fromEntries(
          Object.entries(typed).map(([user, option]) => [user, { option }])
        )
      }
    },
    new Date()
  );

const accounts = async (...usernames) => {
  for (const username of usernames) await createUser({ username });
};

const queue = async () =>
  (await AnswerTally.find().sort({ norm: 1 }).lean()).map((row) => [
    row.norm,
    row.count
  ]);

// Makes the database refuse some writes of a collection, as a real failure would.
const refuseWrites = (collection, validator) =>
  mongoose.connection.db.command({ collMod: collection, validator });

afterEach(async () => {
  vi.restoreAllMocks();
  await refuseWrites("crowdanswers", {});
  await refuseWrites("answertallies", {});
});

describe("how often a suggestion counts", () => {
  it("counts an account once however many matches it types the text in", async () => {
    await accounts("alpha1");
    const prompt = promptDoc();

    await closeRound(prompt, { alpha1: "Loaf cat" });
    await closeRound(prompt, { alpha1: "Loaf cat" });

    expect(await queue()).toEqual([["loaf cat", 1]]);
  });

  it("counts each account that typed it", async () => {
    await accounts("alpha1", "bravo2");
    const prompt = promptDoc();

    await closeRound(prompt, { alpha1: "Loaf cat" });
    await closeRound(prompt, { bravo2: "loaf cat" });

    expect(await queue()).toEqual([["loaf cat", 2]]);
  });

  it("takes no second suggestion of an account for one prompt", async () => {
    await accounts("alpha1", "bravo2");
    const prompt = promptDoc();
    await closeRound(prompt, { alpha1: "Grumpy Cat", bravo2: "Loaf cat" });

    await closeRound(prompt, { alpha1: "Junk one", bravo2: "Junk two" });

    expect(await queue()).toEqual([["loaf cat", 1]]);
  });
});

describe("a write that fails", () => {
  it("counts only the answers that were stored", async () => {
    await accounts("alpha1", "bravo2");
    await refuseWrites("crowdanswers", { user: { $ne: "alpha1" } });
    vi.spyOn(console, "error").mockImplementation(() => {});

    await closeRound(promptDoc(), { alpha1: "Loaf cat", bravo2: "Box cat" });

    expect((await CrowdAnswer.find().lean()).map((row) => row.user)).toEqual([
      "bravo2"
    ]);
    expect(await queue()).toEqual([["box cat", 1]]);
  });

  it("still queues the texts after a suggestion that could not be written", async () => {
    await accounts("alpha1", "bravo2");
    await refuseWrites("answertallies", { norm: { $ne: "loaf cat" } });
    vi.spyOn(console, "error").mockImplementation(() => {});

    await closeRound(promptDoc(), { alpha1: "Loaf cat", bravo2: "Box cat" });

    expect(await queue()).toEqual([["box cat", 1]]);
  });
});

describe("an account that is gone when the round closes", () => {
  it("has neither its answer nor its text stored", async () => {
    await accounts("alpha1", "bravo2");
    await User.deleteOne({ username: "alpha1" });

    await closeRound(promptDoc(), { alpha1: "Loaf cat", bravo2: "Box cat" });

    expect((await CrowdAnswer.find().lean()).map((row) => row.user)).toEqual([
      "bravo2"
    ]);
    expect(await queue()).toEqual([["box cat", 1]]);
  });
});
