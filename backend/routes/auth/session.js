// Sign-in, sign-out and who the caller is.
import bcrypt from "bcryptjs";
import router from "./router.js";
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
  issueSession
} from "../../utils/session.js";
import { schemas, validate } from "../../utils/validate.js";

const BAD_CREDENTIALS = { error: "Invalid username or password" };

// Login
// Authentication
router.get("/verify-token", (req, res) => {
  res.json({
    username: req.user.username,
    email: req.user.email,
    verified: req.user.verified,
    chatBan: req.user.chatBan,
    gameBan: req.user.gameBan,
    role: req.user.role
  });
});

// The client still polls this; the role is read from the database on every request, so there is nothing left to resync.
router.get("/ping", (req, res) => {
  res.status(200).json({ roleChanged: false });
});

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
