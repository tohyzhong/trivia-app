import { afterEach, describe, expect, it, vi } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import { listedCategories } from "../utils/categories.js";

const question = (category) => ({
  question: `A question about ${category}?`,
  options: ["1", "2", "3", "4"],
  correctOption: 1,
  explanation: "Because.",
  category,
  difficulty: 1
});

afterEach(() => vi.useRealTimers());

describe("the categories of the question bank", () => {
  it("shows a category added once a minute has passed, and not before", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await ClassicQuestion.create(question("Math"));
    expect(await listedCategories()).toEqual(["Math"]);
    await ClassicQuestion.create(question("History"));

    vi.advanceTimersByTime(59 * 1000);
    expect(await listedCategories()).toEqual(["Math"]);

    vi.advanceTimersByTime(1000);
    expect((await listedCategories()).sort()).toEqual(["History", "Math"]);
  });
});
