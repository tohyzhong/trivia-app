import mongoose from "mongoose";

const guessSchema = new mongoose.Schema(
  { text: { type: String, required: true }, near: { type: Boolean } },
  { _id: false }
);

// What a finished puzzle of its own day is worth, for the grant of experience to read.
const xpSchema = new mongoose.Schema(
  { key: String, answered: Number, total: Number, correct: Number },
  { _id: false }
);

// One player's play of one day's puzzle.
const dailyAttemptSchema = new mongoose.Schema({
  date: { type: String, required: true },
  user: { type: String, required: true },
  guesses: { type: [guessSchema], default: [] },
  status: {
    type: String,
    enum: ["playing", "won", "lost"],
    default: "playing"
  },
  doneAt: { type: Date },
  // Set for a guest only, whose play goes two days later.
  expireAt: { type: Date },
  xp: { type: xpSchema },
  // Finished, and still to be counted on the account's record.
  uncounted: { type: Boolean }
});

dailyAttemptSchema.index({ date: 1, user: 1 }, { unique: true });
dailyAttemptSchema.index({ user: 1 });
dailyAttemptSchema.index({ uncounted: 1 }, { sparse: true });
dailyAttemptSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

const DailyAttempt = mongoose.model("DailyAttempt", dailyAttemptSchema);

export default DailyAttempt;
