import mongoose from "mongoose";
import { CASE_INSENSITIVE } from "./collation.js";

// Only its own day is ever counted on; a few days are kept to look back at what was spent.
const KEPT_SECONDS = 3 * 24 * 60 * 60;

/**
 * How many calls went to the judging service on one UTC day: a row per account, and one with no
 * account that counts the whole app.
 */
const jevUsageSchema = new mongoose.Schema({
  day: { type: String, required: true },
  user: { type: String, default: null },
  calls: { type: Number, required: true, default: 0 },
  // When the row was made, for the database to drop it by.
  at: { type: Date, default: Date.now, expires: KEPT_SECONDS }
});

// One row to count on: a full row makes the counting upsert fail here instead of starting another.
jevUsageSchema.index(
  { day: 1, user: 1 },
  { unique: true, collation: CASE_INSENSITIVE }
);

export default mongoose.model("JevUsage", jevUsageSchema);
