import { afterEach, describe, expect, it, vi } from "vitest";
import { purgeRetiredQuestions } from "../game/questionBank.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Lobby from "../models/Lobby.js";
import Picture from "../models/Picture.js";
import { removeUnshown } from "../utils/pictures.js";
import { storedPicture } from "./helpers/pictures.js";

const idOf = (path) => path.slice("/api/pictures/".length, -".webp".length);
const isStored = async (path) =>
  Boolean(await Picture.exists({ _id: idOf(path) }));

const removedQuestion = (picture) =>
  KnowledgeQuestion.create({
    question: picture,
    correctOption: "Sigma",
    difficulty: 1,
    approved: true,
    retired: true
  });

afterEach(() => vi.restoreAllMocks());

describe("removing the pictures of removed questions", () => {
  it("skips a question whose picture cannot be removed, and takes it next time", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const stuck = await storedPicture("stuck");
    const other = await storedPicture("other");
    const first = await removedQuestion(stuck);
    await removedQuestion(other);
    const remove = Picture.findOneAndDelete.bind(Picture);
    const failing = vi
      .spyOn(Picture, "findOneAndDelete")
      .mockImplementation((filter, options) =>
        filter._id === idOf(stuck)
          ? Promise.reject(new Error("db down"))
          : remove(filter, options)
      );

    expect(await purgeRetiredQuestions()).toBe(1);

    expect(await KnowledgeQuestion.exists({ _id: first._id })).not.toBeNull();
    expect([await isStored(stuck), await isStored(other)]).toEqual([
      true,
      false
    ]);

    failing.mockRestore();
    expect(await purgeRetiredQuestions()).toBe(1);
    expect(await isStored(stuck)).toBe(false);
  });

  // A lookup over every running match, so it is made only when it can change the answer.
  it("asks what matches hold only when a removed question shows the picture", async () => {
    const lookup = vi.spyOn(Lobby, "distinct");

    await removeUnshown(await storedPicture("unused"));
    expect(lookup).not.toHaveBeenCalled();

    const shown = await storedPicture("shown");
    await removedQuestion(shown);
    await removeUnshown(shown);
    expect(lookup).toHaveBeenCalled();
  });
});
