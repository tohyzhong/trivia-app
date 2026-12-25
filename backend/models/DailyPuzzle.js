import mongoose from "mongoose";

// The one puzzle of a UTC day.
const dailyPuzzleSchema = new mongoose.Schema(
  {
    date: { type: String, required: true, unique: true },
    questionId: { type: mongoose.Schema.Types.ObjectId, required: true },
    // The picture the stages were made from: a question that shows another one has withdrawn it.
    picture: { type: String, required: true },
    // The six pictures a player is shown, the last one the stored picture.
    stages: { type: [Buffer], required: true }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

const DailyPuzzle = mongoose.model("DailyPuzzle", dailyPuzzleSchema);

/** @param {number} time */
export const dayOf = (time) => new Date(time).toISOString().slice(0, 10);

/**
 * Takes down the puzzles `filter` matches. A day that has not begun has no attempt, so its record
 * is deleted and the scheduled step makes another. Today and past days keep theirs without the
 * stored pictures: they stay withdrawn and get no other puzzle, which would take over the attempts.
 * No picture is kept for them to match: the same one, uploaded again, would revive an empty puzzle.
 */
export async function withdrawPuzzles(filter, session) {
  // One reading of the clock, so that both writes agree on which days have begun.
  const today = dayOf(Date.now());
  await DailyPuzzle.deleteMany(
    { ...filter, date: { $gt: today } },
    { session }
  );
  await DailyPuzzle.updateMany(
    { ...filter, date: { $lte: today } },
    { $set: { stages: [], picture: "" } },
    { session }
  );
}

export default DailyPuzzle;
