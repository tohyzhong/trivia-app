import { assertCanModerate } from "../routes/authMiddleware.js";
import User from "../models/User.js";
import { leaveAllLobbies } from "../game/leave.js";
import { audited } from "./audit.js";
import {
  ensureSuperadminGuard,
  otherSuperadminRemains
} from "./lastSuperadmin.js";
import { closeUserSockets } from "./revoke.js";

// An account stored without a role is a user; a bare `role: "user"` filter would never match it.
export const roleIs = (role = "user") =>
  role === "user" ? { $in: ["user", null] } : role;

const roleChange = (target, from, to) => ({
  action: "role_change",
  target: target.username,
  detail: `${from ?? "user"} to ${to}`
});

/**
 * Sets the role and bumps the token version; the audit row commits with the change, so a row that
 * cannot be written undoes the change and throws. Demoting a superadmin is refused, with nothing
 * written, when no other superadmin remains. Returns the reason it was refused, or null.
 */
export async function applyRole(req, target, newRole) {
  if (target.role === "superadmin") await ensureSuperadminGuard();
  const refused = await audited(req, async (txn, record) => {
    if (
      target.role === "superadmin" &&
      !(await otherSuperadminRemains(txn, target._id))
    )
      return "The last superadmin cannot be demoted";
    // Conditional on the role the caller's checks read: a concurrent change makes this a no-op.
    const stored = await User.findOneAndUpdate(
      { _id: target._id, role: roleIs(target.role) },
      { $set: { role: newRole }, $inc: { tokenVersion: 1 } },
      { session: txn }
    );
    if (!stored) return "Role changed meanwhile, retry";
    await record(roleChange(target, target.role, newRole));
    return null;
  });
  if (!refused) closeUserSockets(target.username);
  return refused;
}

// The audit action of a ban flag, as [set, lifted].
const BAN_ACTIONS = {
  gameBan: ["ban", "unban"],
  chatBan: ["chat_ban", "chat_unban"]
};

/**
 * Flips a ban flag after the moderation check, for the signed-in user of `req`, and commits the audit
 * row with the stated `reason` together with the flag (a row that cannot be written undoes the flag
 * and throws). Null: no such user, or already in that
 * state. Setting a ban ends the target's sessions (token version) and closes their sockets, and a
 * game ban also takes the player out of every lobby; lifting a ban leaves the player's sessions alone.
 */
export async function setBan(req, username, field, unban, reason) {
  const actor = req.user;
  const target = await User.findOne(
    { username: { $eq: username } },
    "role gameBan"
  ).lean();
  if (!target) return null;
  assertCanModerate(actor, target);

  const changed = await audited(req, async (txn, record) => {
    // Conditional on the role just checked: a concurrent promotion makes this a no-op.
    const stored = await User.findOneAndUpdate(
      { _id: target._id, role: roleIs(target.role), [field]: { $eq: unban } },
      {
        $set: { [field]: !unban },
        ...(!unban && { $inc: { tokenVersion: 1 } })
      },
      { returnDocument: "after", session: txn }
    );
    if (stored)
      await record({
        action: BAN_ACTIONS[field][Number(unban)],
        target: username,
        detail: reason
      });
    return stored;
  });
  if (!unban) {
    if (changed) closeUserSockets(username);
    // The in-lobby routes do not check the ban, so a banned player must not stay on a roster. A
    // repeated ban runs the leave again, which finishes one that failed the first time.
    if (field === "gameBan" && (changed || target.gameBan))
      await leaveAllLobbies(username);
  }
  return changed;
}
