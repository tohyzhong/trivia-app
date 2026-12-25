import mongoose from "mongoose";

/**
 * One trending meme name, for an admin to write a question from. `rank` is its position in the
 * latest ranking that held it, so only the rows with the newest `lastSeenAt` are ranked now.
 */
const screenSchema = new mongoose.Schema(
  {
    meme: { type: Boolean, required: true },
    safe: { type: Boolean, required: true },
    relevance: { type: Number, min: 0, max: 1, required: true },
    at: { type: Date, required: true }
  },
  { _id: false }
);

const trendSuggestionSchema = new mongoose.Schema({
  imgflipId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  // The name as answers are compared; empty for a name with no letters or digits.
  norm: { type: String, default: "" },
  rank: { type: Number, required: true },
  firstSeenAt: { type: Date, required: true },
  lastSeenAt: { type: Date, required: true },
  status: { type: String, enum: ["new", "used", "dismissed"], default: "new" },
  // Set only by the screening job; absent means unscreened.
  screen: { type: screenSchema }
});

trendSuggestionSchema.index({ lastSeenAt: -1, rank: 1 });

export default mongoose.model("TrendSuggestion", trendSuggestionSchema);
