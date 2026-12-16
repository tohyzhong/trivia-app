import mongoose from "mongoose";
import AuditLog, { DETAIL_MAX } from "../models/AuditLog.js";
import { logSecurity, maskEmails } from "./logger.js";

// The actor defaults to the signed-in user; a link or the payment provider acts without a session,
// so those pass their own.
const rowOf = (
  req,
  { action, target, detail = "", actor = req.user?.username, actorRole }
) => ({
  actor: actor ?? "unknown",
  actorRole: actorRole ?? req.user?.role ?? "user",
  action,
  target,
  detail: maskEmails(detail).slice(0, DETAIL_MAX),
  reqId: req.id
});

// The security line of a row that was written, with the `fields` its entry named (kept out of the row).
const logAudited = (row) =>
  logSecurity(row.action, {
    reqId: row.reqId,
    actor: row.actor,
    target: row.target,
    ...row.fields
  });

// Appends the row inside the caller's transaction, so the row and the change it records commit or
// fail together. A failed write throws and aborts the transaction. Answers the row and the `fields`
// of its entry, for `logAudited` once the transaction has committed.
async function auditIn(session, req, { fields, ...entry }) {
  const row = rowOf(req, entry);
  await AuditLog.create([row], { session });
  return { ...row, fields };
}

/**
 * Runs `work(txn, record)` in one transaction: every change it makes with `{ session: txn }` and
 * every row it writes with `record(entry)` commit together or not at all (an entry may carry
 * `fields`, extra fields of its security line that the row does not store). A row that cannot be
 * written throws, so the change is undone and the caller answers an error. The security lines are
 * logged once the transaction has committed. Answers what `work` answers.
 */
export async function audited(req, work) {
  const rows = [];
  const result = await mongoose.connection.transaction((txn) => {
    // A transient failure runs the callback again: only the rows of the committed run are logged.
    rows.length = 0;
    return work(txn, async (entry) => {
      rows.push(await auditIn(txn, req, entry));
    });
  });
  rows.forEach(logAudited);
  return result;
}
