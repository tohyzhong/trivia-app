import SuperadminGuard from "../models/SuperadminGuard.js";
import User from "../models/User.js";

const GUARD = { _id: "superadmin" };

/**
 * Creates the guard document when it is missing. Call it before the transaction that removes a
 * superadmin starts, so the document is in the transaction's snapshot and the server settles two
 * first-ever creations (inside a transaction two inserts of it would fail on the duplicate key, and
 * a write to a document the snapshot does not hold changes nothing).
 */
export const ensureSuperadminGuard = () =>
  SuperadminGuard.updateOne(
    GUARD,
    { $setOnInsert: { removals: 0 } },
    { upsert: true }
  );

/**
 * Inside the caller's transaction, after `ensureSuperadminGuard`: whether a superadmin other than
 * `userId` remains, so a demotion or deletion of `userId` may go on. It first writes the guard
 * document, so two removals of superadmins running at once conflict instead of each seeing the
 * other still in place (two transactions that write different users would both commit); the retry
 * reads the other's result.
 */
export async function otherSuperadminRemains(txn, userId) {
  await SuperadminGuard.updateOne(
    GUARD,
    { $inc: { removals: 1 } },
    { session: txn }
  );
  return Boolean(
    await User.exists(
      { role: "superadmin", _id: { $ne: userId } },
      { session: txn }
    )
  );
}
