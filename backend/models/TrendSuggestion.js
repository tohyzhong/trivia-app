import mongoose from "mongoose";

/**
 * One trending meme name, for an admin to write a question from. `rank` is its position in the
 * latest ranking that held it, so only the rows with the newest `lastSeenAt` are ranked now.
 */
const trendSuggestionSchema = new mongoose.Schema({
  imgflipId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  // The name as answers are compared; empty for a name with no letters or digits.
  norm: { type: String, default: "" },
  rank: { type: Number, required: true },
  firstSeenAt: { type: Date, required: true },
  lastSeenAt: { type: Date, required: true },
  status: { type: String, enum: ["new", "used", "dismissed"], default: "new" }
});

trendSuggestionSchema.index({ lastSeenAt: -1, rank: 1 });

export default mongoose.model("TrendSuggestion", trendSuggestionSchema);
