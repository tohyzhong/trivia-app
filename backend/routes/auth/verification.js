// Sign-up and the proof that the account's email address is its owner's.
import router from "./router.js";
import User from "../../models/User.js";
import Profile from "../../models/Profile.js";
import { mailer } from "../../utils/mail.js";
import { verifyEmail } from "../../utils/mailTemplates.js";
import { LINK_USED, signLink, verifyLink } from "../../utils/links.js";
import { isDuplicateKey, serverError } from "../../utils/http.js";
import { hashPassword } from "../../utils/passwordHash.js";
import { breachFailure } from "../../utils/password.js";
import { schemas, validate } from "../../utils/validate.js";

const emptyStats = () => ({ solo: {}, coop: {}, versus: {}, overall: {} });

/** Stores a new account with its profile, or neither. */
async function createAccount({ email, username, password }) {
  const hashedPassword = await hashPassword(password);
  const user = await User.create({
    email,
    username,
    password: hashedPassword,
    previousPasswords: [hashedPassword],
    verified: false,
    chatBan: false,
    gameBan: false,
    role: "user"
  });

  try {
    await Profile.create({
      username,
      profilePicture: "",
      coins: { earned: 0, bought: 0 },
      matchHistory: [],
      powerups: {
        hintBoosts: 0,
        addTimes: 0,
        doublePoints: 0
      },
      leaderboardStats: { classic: emptyStats(), knowledge: emptyStats() },
      reports: {}
    });
  } catch (err) {
    // An account without a profile could never sign in to the game, nor register again.
    await User.deleteOne({ _id: user._id });
    throw err;
  }
  return user;
}

// Mails the verification link to a user; true when it was delivered.
const sendVerificationMail = async (user) => {
  const token = signLink(
    "verify",
    { sub: String(user._id), email: user.email },
    "1h"
  );

  const link = `${process.env.FRONTEND_URL}/settings/verify-action?action=verify#token=${token}`;
  return mailer.sendMail({
    to: user.email,
    ...verifyEmail({ username: user.username, link })
  });
};

// Register
router.post(
  "/register",
  validate({ body: schemas.register }),
  async (req, res) => {
    const { email, username, password } = req.body;

    try {
      const breached = await breachFailure(password);
      if (breached) return res.status(breached.status).json(breached.body);

      const user = await createAccount({ email, username, password });
      const mailSent = await sendVerificationMail(user);

      res.status(201).json({ message: "User registered", mailSent });
    } catch (err) {
      if (isDuplicateKey(err)) {
        const dupField = Object.keys(err.keyPattern)[0];
        return res.status(400).json({
          errors: [
            {
              msg: `${
                dupField.charAt(0).toUpperCase() + dupField.slice(1)
              } is already in use.`
            }
          ]
        });
      }

      serverError(res, err);
    }
  }
);

// Request Verification Email
router.post(
  "/send-verification-email",
  validate({ body: schemas.sendVerification }),
  async (req, res) => {
    const { username } = req.body;

    try {
      const user = await User.findOne({ username: { $eq: username } });
      // One answer for an unknown, a verified and an unverified account, sent before any mail.
      res.status(200).json({
        message:
          "If the account exists and is not verified, a verification email was sent."
      });
      if (user && !user.verified) await sendVerificationMail(user);
    } catch (err) {
      if (res.headersSent) console.error(err);
      else serverError(res, err);
    }
  }
);

// Email Verification API
router.post(
  "/verify",
  validate({ body: schemas.linkToken }),
  async (req, res) => {
    let claims;
    try {
      claims = verifyLink(req.body.token, "verify");
    } catch {
      return res.status(400).json({ error: "Invalid or expired token" });
    }

    try {
      const verified = await User.findOneAndUpdate(
        { _id: claims.sub, email: claims.email, verified: false },
        { $set: { verified: true } }
      );
      if (!verified) return res.status(LINK_USED.status).json(LINK_USED.body);

      return res.status(200).json({ message: "User verified successfully!" });
    } catch (err) {
      serverError(res, err, "Error verifying token");
    }
  }
);
