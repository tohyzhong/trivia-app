import { describe, expect, it } from "vitest";
import { isPlayable, removeQuestion } from "../game/questionBank.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import { createLobby } from "./helpers/lobbyBuilder.js";

describe("isPlayable", () => {
  it.each([
    ["a question stored before moderation", {}],
    ["an approved question", { approved: true }],
    ["a question that was never retired", { retired: false }]
  ])("is true for %s", (_name, question) => {
    expect(isPlayable(question)).toBe(true);
  });

  it.each([
    ["a rejected question", { approved: false }],
    ["a retired question", { retired: true }],
    [
      "a question that is approved but retired",
      { approved: true, retired: true }
    ]
  ])("is false for %s", (_name, question) => {
    expect(isPlayable(question)).toBe(false);
  });
});

describe("removeQuestion", () => {
  it("deletes a question no match uses even while another match is running", async () => {
    const lobby = await createLobby();
    await lobby.start();
    const [{ _id }] = await ClassicQuestion.insertMany([
      {
        question: "Unused?",
        options: ["A", "B", "C", "D"],
        correctOption: 1,
        explanation: "Because.",
        category: "Art",
        difficulty: 1
      }
    ]);

    const req = { id: "req-1", user: { username: "mod", role: "admin" } };
    const removed = await removeQuestion("classic", { _id }, req, {
      action: "question_delete",
      target: `classic:${_id}`
    });

    expect(removed.question).toBe("Unused?");
    expect(await ClassicQuestion.exists({ _id })).toBeNull();
  });
});
