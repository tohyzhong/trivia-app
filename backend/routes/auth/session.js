// Sign-in, sign-out and who the caller is.
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import router from "./router.js";
import { authenticateOrGuest } from "../authMiddleware.js";
import Lobby from "../../models/Lobby.js";
import User from "../../models/User.js";
import { serverError } from "../../utils/http.js";
import {
  hashPassword,
  isOutdated,
  spendCheckTime
} from "../../utils/passwordHash.js";
import { secondFactorStep } from "../../utils/mfa.js";
import { isStaff } from "../../utils/roles.js";
import {
  accountSummary,
  clearSession,
  issueGuestSession,
  issueSession,
  resolveSession,
  sessionCookieName
} from "../../utils/session.js";
import { hasProfanity } from "../../utils/textSafety.js";
import { schemas, validate } from "../../utils/validate.js";

const BAD_CREDENTIALS = { error: "Invalid username or password" };

// A visitor without a session cookie is a guest; a cookie goes through the usual session check.
const guestOrSession = (req, res, next) =>
  req.cookies[sessionCookieName()]
    ? authenticateOrGuest(req, res, next)
    : res.json({ guest: true });

router.get("/me", guestOrSession, (req, res) => {
  if (req.user.guest) {
    return res.json({
      ...req.user,
      verified: true,
      role: "guest",
      email: null
    });
  }
  res.json({
    guest: false,
    username: req.user.username,
    ...accountSummary(req.user)
  });
});

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

// 256 is a multiple of 32, so each letter is equally likely. The hyphen keeps the name apart from
// every account: signup takes letters and numbers only.
const randomGuestName = () =>
  `Guest-${Array.from(crypto.randomBytes(8), (byte) => BASE32[byte % 32]).join("")}`;

// A name no live lobby is hosted under, and one that could be shown to anyone.
async function freeGuestName() {
  for (;;) {
    const name = randomGuestName();
    if (!hasProfanity(name) && !(await Lobby.exists({ host: name })))
      return name;
  }
}

router.post("/guest", async (req, res) => {
  try {
    // The guest cookie would replace the account's in every tab of this browser.
    if (await resolveSession(req.cookies[sessionCookieName()]))
      return res.status(409).json({ message: "You are already signed in." });
    const username = await freeGuestName();
    const expiresAt = issueGuestSession(res, username);
    res.json({ username, guest: true, expiresAt });
  } catch (err) {
    serverError(res, err);
  }
});

// Login
router.post("/login", validate({ body: schemas.login }), async (req, res) => {
  const { username, password } = req.body;
  try {
    const user = await User.findOne({ username: { $eq: username } }).select(
      "+mfa"
    );
    // One answer, and the same hashing work, whether the account is missing or the password wrong.
    const isMatch = user
      ? await bcrypt.compare(password, user.password)
      : await spendCheckTime(password);
    if (!user || !isMatch) return res.status(401).json(BAD_CREDENTIALS);

    if (isOutdated(user.password)) {
      const upgraded = await hashPassword(password);
      await User.updateOne(
        { _id: user._id, password: user.password },
        { $set: { password: upgraded } }
      );
      // A mailed link is bound to the stored hash, so it must be made from the new one.
      user.password = upgraded;
    }

    // Staff get no session from a password alone: they go on to the second factor.
    if (isStaff(user.role)) return secondFactorStep(res, user);

    issueSession(res, user);

    res.json(accountSummary(user));
  } catch (err) {
    serverError(res, err);
  }
});

// Logout
router.post("/logout", (req, res) => {
  clearSession(res);
  res.status(200).json({ message: "Logged out successfully" });
});
