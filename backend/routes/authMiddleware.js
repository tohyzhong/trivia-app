import {
  renewSession,
  resolveSession,
  sessionCookieName
} from "../utils/session.js";

// req.user comes from the database, never from the cookie, so bans and role changes apply at once.
const authenticate = async (req, res, next) => {
  const session = await resolveSession(req.cookies[sessionCookieName()]);
  if (!session) return res.status(401).json({ message: "Not authenticated" });

  req.user = session.user;
  renewSession(res, session);
  next();
};

export default authenticate;
