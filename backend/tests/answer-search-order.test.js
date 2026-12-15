import { describe, expect, it } from "vitest";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { buildAnswerNames } from "../game/answerNames.js";
import { suggestAnswerNames } from "../game/answerSearch.js";

const image = "https://cdn.example.test/meme.jpg";

const store = (names) =>
  KnowledgeQuestion.insertMany(
    names.map((correctOption) => ({
      question: image,
      correctOption,
      difficulty: 1
    }))
  );

describe("the names suggested for a typed prefix", () => {
  it("orders names that only a later word starts with by how often they are used", async () => {
    // The word index lists "brave" before "bravo", so the order of use differs from the order found.
    await store(["Alpha Brave", "Zulu Bravo", "Zulu Bravo", "Zulu Bravo"]);
    await buildAnswerNames();

    expect(await suggestAnswerNames("br")).toEqual([
      "Zulu Bravo",
      "Alpha Brave"
    ]);
  });

  it("names a name once when both its start and a later word start with the typed text", async () => {
    await store(["Man Man", "Manx"]);
    await buildAnswerNames();

    expect(await suggestAnswerNames("man")).toEqual(["Man Man", "Manx"]);
  });
});
