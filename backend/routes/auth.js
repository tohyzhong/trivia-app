import express from "express";
import bcrypt from "bcryptjs";
import User from "../models/User.js";
import { CASE_INSENSITIVE } from "../models/collation.js";
import Profile from "../models/Profile.js";
import { mailer } from "../utils/mail.js";
import { passwordReset, verifyEmail } from "../utils/mailTemplates.js";
import {
  LINK_USED,
  signBoundLink,
  signLink,
  userOfPasswordLink,
  verifyLink
} from "../utils/links.js";
import { isDuplicateKey, serverError } from "../utils/http.js";
import {
  hashPassword,
  isOutdated,
  spendCheckTime
} from "../utils/passwordHash.js";
import { breachFailure, replacePassword } from "../utils/password.js";
import { secondFactorStep } from "../utils/mfa.js";
import { isStaff } from "../utils/roles.js";
import {
  accountSummary,
  clearSession,
  issueSession
} from "../utils/session.js";
import { schemas, validate } from "../utils/validate.js";
const router = express.Router();

const BAD_CREDENTIALS = { error: "Invalid username or password" };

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

// Register
router.post(
  "/register",
  validate({ body: schemas.register }),
  async (req, res) => {
    const { email, username, password } = req.body;

    try {
      const breached = await breachFailure(password);
      if (breached) return res.status(breached.status).json(breached.body);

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
          currency: 0,
          matchHistory: [],
          powerups: {
            hintBoosts: 0,
            addTimes: 0,
            doublePoints: 0
          },
          leaderboardStats: {
            classic: {
              solo: {},
              coop: {},
              versus: {},
              overall: {}
            },
            knowledge: {
              solo: {},
              coop: {},
              versus: {},
              overall: {}
            }
          },
          reports: {}
        });
      } catch (err) {
        // An account without a profile could never sign in to the game, nor register again.
        await User.deleteOne({ _id: user._id });
        throw err;
      }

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

    // await Profile.updateOne(
    //   { username },
    //   {
    //     $setOnInsert: {
    //       username,
    //       profilePicture: '',
    //       winRate: 0,
    //       correctRate: 0,
    //       correctNumber: 0,
    //       friends: [],
    //       currency: 0
    //     }
    //   },
    //   { upsert: true }
    // );

    // await Profile.updateOne(
    //   { username },
    //   [
    //     {
    //       $set: {
    //         profilePicture: {
    //           $cond: [{ $eq: [{ $ifNull: ["$profilePicture", null] }, null] }, "", "$profilePicture"]
    //         },
    //         winRate: {
    //           $cond: [{ $eq: [{ $ifNull: ["$winRate", null] }, null] }, 0, "$winRate"]
    //         },
    //         correctRate: {
    //           $cond: [{ $eq: [{ $ifNull: ["$correctRate", null] }, null] }, 0, "$correctRate"]
    //         },
    //         correctNumber: {
    //           $cond: [{ $eq: [{ $ifNull: ["$correctNumber", null] }, null] }, 0, "$correctNumber"]
    //         },
    //         friends: {
    //           $cond: [{ $eq: [{ $ifNull: ["$friends", null] }, null] }, [], "$friends"]
    //         },
    //         currency: {
    //           $cond: [{ $eq: [{ $ifNull: ["$currency", null] }, null] }, 0, "$currency"]
    //         }
    //       }
    //     }
    //   ]
    // );

    // await User.updateOne(
    //   { username },
    //   [
    //     {
    //       $set: {
    //         verified: {
    //           $cond: [{ $eq: [{ $ifNull: ["$verified", null] }, null] }, false, "$verified"]
    //         }
    //       }
    //     }
    //   ]
    // );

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

// Forgot Password
router.post(
  "/forgotpassword",
  validate({ body: schemas.forgotPassword }),
  async (req, res) => {
    const { email } = req.body;
    try {
      // Mixed-case addresses stored before emails were lower-cased still match.
      const user = await User.findOne({ email: { $eq: email } }).collation(
        CASE_INSENSITIVE
      );
      // The same answer for every address, sent before any mail, so neither the body nor the timing tells which accounts exist.
      res.status(200).json({
        message: "If an account uses that address, a reset link was sent."
      });
      if (!user) return;

      const token = signBoundLink("reset", user, "10m");
      const link = `${process.env.FRONTEND_URL}/auth/forgotpassword#token=${token}`;
      // The mailer logs a mail it could not send; the page was already answered.
      await mailer.sendMail({
        to: user.email,
        ...passwordReset({ username: user.username, link })
      });
    } catch (err) {
      if (res.headersSent) console.error(err);
      else serverError(res, err);
    }
  }
);

// Verify Password Reset Token
router.post(
  "/verifyreset",
  validate({ body: schemas.linkToken }),
  async (req, res) => {
    try {
      const user = await userOfPasswordLink(
        verifyLink(req.body.token, "reset")
      );
      if (!user) return res.status(LINK_USED.status).json(LINK_USED.body);
      return res.status(200).json({ email: user.email });
    } catch {
      return res.status(400).json({ error: "Invalid or expired token" });
    }
  }
);

// Reset password
router.post(
  "/resetpassword",
  validate({ body: schemas.resetPassword }),
  async (req, res) => {
    const { token, password } = req.body;

    let claims;
    try {
      claims = verifyLink(token, "reset");
    } catch {
      return res.status(400).json({ error: "Invalid or expired token." });
    }

    try {
      const failure = await replacePassword(claims, password);
      if (failure) return res.status(failure.status).json(failure.body);
      clearSession(res);
      return res.status(200).json({ message: "Password reset successfully." });
    } catch (err) {
      return serverError(res, err);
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

export default router;
