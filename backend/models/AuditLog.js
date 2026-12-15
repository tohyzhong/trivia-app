import mongoose from "mongoose";

const DAYS_KEPT = 400;
export const DETAIL_MAX = 300;

/**
 * One row per administrative or account-changing action: who did what to whom, and the request it
 * came in on. Rows are only ever appended; the TTL index on `at` is the only thing that removes one.
 */
const auditLogSchema = new mongoose.Schema({
  at: { type: Date, default: Date.now },
  actor: { type: String, required: true },
  actorRole: { type: String, required: true },
  action: { type: String, required: true },
  target: { type: String },
  detail: { type: String, maxlength: DETAIL_MAX, default: "" },
  reqId: { type: String }
});

auditLogSchema.index({ at: 1 }, { expireAfterSeconds: DAYS_KEPT * 24 * 3600 });

export default mongoose.model("AuditLog", auditLogSchema);
