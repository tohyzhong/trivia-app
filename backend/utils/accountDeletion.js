import Friend from "../models/Friend.js";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { leaveAllLobbies } from "../game/leave.js";
import { audited } from "./audit.js";
import {
  ensureSuperadminGuard,
  otherSuperadminRemains
} from "./lastSuperadmin.js";
import { LINK_USED } from "./links.js";
import { closeUserSockets } from "./revoke.js";

const LAST_SUPERADMIN = {
  status: 409,
  body: { message: "The last superadmin cannot be deleted" }
};

/**
 * Deletes the user a delete-account link is bound to; the audit row commits with the deletion.
 * A superadmin is refused, with nothing written, when no other superadmin remains. Returns
 * `{ status, body }` for the failure to send, or the deleted user.
 */
async function deleteUser(req, claims) {
  // The role is read inside the transaction, whose snapshot must already hold the guard document.
  await ensureSuperadminGuard();
  const outcome = await audited(req, async (txn, record) => {
    const owner = await User.findOne(
      { _id: claims.sub, email: claims.email },
      "username role",
      { session: txn }
    ).lean();
    if (!owner) return LINK_USED;
    if (
      owner.role === "superadmin" &&
      !(await otherSuperadminRemains(txn, owner._id))
    )
      return LAST_SUPERADMIN;
    const { deletedCount } = await User.deleteOne(
      { _id: owner._id, email: claims.email },
      { session: txn }
    );
    if (!deletedCount) return LINK_USED;
    await record({
      action: "account_delete",
      actor: owner.username,
      actorRole: owner.role ?? "user",
      target: owner.username
    });
    return owner;
  });
  if (!outcome.status) closeUserSockets(outcome.username);
  return outcome;
}

/**
 * Deletes the account a delete-account link is bound to, with its profile and friend links. The
 * lobbies are left first: when that fails nothing is deleted and the same link can be used again.
 * The account and its audit row go together, before its profile and friend links. Returns
 * `{ status, body }` for the failure to send, or null once the account is gone.
 */
export async function deleteAccount(req, claims) {
  const owner = await User.findOne(
    { _id: claims.sub, email: claims.email },
    "username role"
  ).lean();
  if (!owner) return LINK_USED;
  // Refused before anything changes; deleteUser still settles two deletions racing for the last seat.
  if (
    owner.role === "superadmin" &&
    !(await User.exists({ role: "superadmin", _id: { $ne: owner._id } }))
  )
    return LAST_SUPERADMIN;
  await leaveAllLobbies(owner.username);

  const user = await deleteUser(req, claims);
  if (user.status) return user;
  await Promise.all([
    Profile.findOneAndDelete({ username: user.username }),
    Friend.deleteMany({
      $or: [{ from: user.username }, { to: user.username }]
    })
  ]);
  return null;
}
