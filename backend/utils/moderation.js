import { assertCanModerate } from "../routes/authMiddleware.js";
import User from "../models/User.js";
import { closeUserSockets } from "./revoke.js";

// An account stored without a role is a user; a bare `role: "user"` filter would never match it.
export const roleIs = (role = "user") =>
  role === "user" ? { $in: ["user", null] } : role;

/** Sets the role and bumps the token version. Returns the reason it was refused, or null. */
export async function applyRole(target, newRole) {
  // Conditional on the role the caller's checks read: a concurrent change makes this a no-op.
  const changed = await User.findOneAndUpdate(
    { _id: target._id, role: roleIs(target.role) },
    { $set: { role: newRole }, $inc: { tokenVersion: 1 } }
  );
  if (!changed) return "Role changed meanwhile, retry";
  closeUserSockets(target.username);

  // Demote first, then look: two concurrent demotions cannot both pass a check made beforehand.
  if (
    target.role === "superadmin" &&
    !(await User.exists({ role: "superadmin" }))
  ) {
    await User.updateOne(
      { _id: target._id, role: { $eq: newRole } },
      // Versions only go up: lowering one would make a cookie signed out by the demotion valid again.
      { $set: { role: target.role }, $inc: { tokenVersion: 1 } }
    );
    return "The last superadmin cannot be demoted";
  }
  return null;
}

/** Flips a ban flag after the moderation check. Null: no such user, or already in that state. */
export async function setBan(actor, username, field, unban) {
  const target = await User.findOne(
    { username: { $eq: username } },
    "role"
  ).lean();
  if (!target) return null;
  assertCanModerate(actor, target);

  // Conditional on the role just checked: a concurrent promotion makes this a no-op.
  return User.findOneAndUpdate(
    { _id: target._id, role: roleIs(target.role), [field]: { $eq: unban } },
    { $set: { [field]: !unban } },
    { returnDocument: "after" }
  );
}
