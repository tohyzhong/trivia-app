import mongoose from "mongoose";

/** The most answers stored for one meme; a new question past it is judged and not stored. */
export const MAX_STORED_ANSWERS = 500;

/** What the judge said to one question about one meme, so a question is paid for once. */
const twentyQAnswerSchema = new mongoose.Schema({
  meme: { type: mongoose.Schema.Types.ObjectId, required: true },
  // The question as `questionKey` folds it; empty for one made of closing punctuation alone.
  norm: { type: String, default: "" },
  // The meme's change stamp the answer was given for: an edited meme is asked about again.
  stamp: { type: Number, required: true },
  answer: { type: String, required: true, enum: ["yes", "no", "can't tell"] }
});

twentyQAnswerSchema.index({ meme: 1, norm: 1 }, { unique: true });

export default mongoose.model("TwentyQAnswer", twentyQAnswerSchema);
