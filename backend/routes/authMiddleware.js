import { STAFF_ROLES } from "../utils/roles.js";
import {
  renewSession,
  resolveGuest,
  resolveSession,
  sessionCookieName
} from "../utils/session.js";

// req.user comes from the database, never from the cookie, so bans and role changes apply at once.
// The deny-by-default mount in server.js runs this first; a router's own use of it then passes through.
const authenticate = async (req, res, next) => {
  if (req.user) return next();

  const session = await resolveSession(req.cookies[sessionCookieName()]);
  if (!session) return res.status(401).json({ message: "Not authenticated" });

  req.user = session.user;
  renewSession(res, session);
  next();
};

export default authenticate;

/**
 * A signed-in account or a guest. Only the routes a solo game needs use it; to `authenticate`, and
 * so to every other route, a guest token is no session.
 */
export const authenticateOrGuest = (req, res, next) => {
  const guest = resolveGuest(req.cookies[sessionCookieName()]);
  if (!guest) return authenticate(req, res, next);
  req.user = guest;
  next();
};

const RANK = { user: 0, admin: 1, superadmin: 2 };

// Who may move whom to which role, by the actor's role then the target's current role.
const ROLE_CHANGES = {
  superadmin: {
    user: ["admin"],
    admin: ["superadmin", "user"],
    superadmin: ["admin"]
  },
  admin: { user: ["admin"] }
};

/** Allow-list: only the named roles pass. An unknown or missing role never does. */
export const requireRole =
  (...roles) =>
  (req, res, next) =>
    roles.includes(req.user?.role)
      ? next()
      : res.status(403).json({ message: "You are not authorised to do this." });

/** Admins and superadmins: the roles `isStaff` names. */
export const staff = requireRole(...STAFF_ROLES);

/** Accounts whose email address is confirmed: the game and its content need a reachable owner. */
export const requireVerified = (req, res, next) =>
  req.user?.verified === true
    ? next()
    : res.status(403).json({ message: "Verify your email address first." });

/** A guest has no email address to confirm. */
export const requireVerifiedOrGuest = (req, res, next) =>
  req.user.guest ? next() : requireVerified(req, res, next);

/**
 * A game-banned account keeps sign-in, its profile and the pages that reach support, and loses the
 * shop, contributions, reports and friend requests. `req.user` is read from the database on each
 * request, so a ban applies at once.
 */
export const requireNotGameBanned = (req, res, next) =>
  req.user?.gameBan === true
    ? res.status(403).json({
        message:
          "Your account is banned from the game. Contact support if you think this is a mistake."
      })
    : next();

/** The shop, contributions and reports need a verified account that is not game-banned. */
export const requireVerifiedPlayer = [requireNotGameBanned, requireVerified];

const denied = (message) => Object.assign(new Error(message), { status: 403 });
const REFUSED = "Unauthorised attempt.";

// An account stored without a role is a user. Any other role not in RANK ranks above everyone as a
// target (so it is never moderated by mistake) and below everyone as an actor.
const rankOf = (role, unknown) =>
  Object.hasOwn(RANK, role ?? "user") ? RANK[role ?? "user"] : unknown;

/**
 * Throws a 403 error unless `actor` may act on `target` (both `{ _id, role }`): never on themselves,
 * and only on a strictly lower role. `allowPeer` lets the actor also act on an equal role.
 */
export function assertCanModerate(actor, target, { allowPeer = false } = {}) {
  if (String(actor._id) === String(target._id))
    throw denied("You cannot manage your own account's status");
  const gap = rankOf(actor.role, -1) - rankOf(target.role, Infinity);
  if (gap < 0 || (gap === 0 && !allowPeer)) throw denied(REFUSED);
}

/** Throws a 403 error unless `actor` may move `target` to `newRole`; superadmins may demote each other. */
export function assertCanChangeRole(actor, target, newRole) {
  assertCanModerate(actor, target, { allowPeer: actor.role === "superadmin" });
  if (!ROLE_CHANGES[actor.role]?.[target.role]?.includes(newRole))
    throw denied(REFUSED);
}
