import mongoose from "mongoose";

/**
 * The single document every transaction that takes a superadmin away writes (see
 * `utils/lastSuperadmin.js`). Two such transactions running at once write the same document, so they
 * conflict and the retry sees the other's result; the count itself is only a change to write.
 */
const superadminGuardSchema = new mongoose.Schema({
  _id: String,
  removals: { type: Number, default: 0 }
});

export default mongoose.model("SuperadminGuard", superadminGuardSchema);
