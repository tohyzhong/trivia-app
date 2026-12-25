import mongoose from "mongoose";
import { beforeEach } from "vitest";
import JudgedAnswer from "../../models/JudgedAnswer.js";

export const says = (noul) => async () => ({
  answers: { same: { type: "noul", noul } }
});

export const stored = () =>
  JudgedAnswer.find({}, { _id: 0, norm: 1, accepted: 1 }).lean();

let questionId;

/** Gives every test of the file that imports this a question of its own. */
export function useFreshQuestion() {
  beforeEach(() => {
    questionId = new mongoose.Types.ObjectId();
  });
}

// A knowledge lobby with one open round: `typed` holds each player's answer by username.
export const lobbyWith = (
  typed,
  { canonical = "Bad Luck Brian", aliases, ...rest } = {}
) => ({
  gameType: "versus-knowledge",
  gameSettings: {},
  players: Object.fromEntries(Object.keys(typed).map((name) => [name, {}])),
  gameState: {
    question: { _id: questionId, correctOption: canonical, aliases },
    answers: Object.fromEntries(
      Object.entries(typed).map(([name, option]) => [name, { option }])
    )
  },
  ...rest
});
