import express from "express";
import bcrypt from "bcryptjs";
import User from "../models/User.js";
import Profile from "../models/Profile.js";
import { mailer } from "../utils/mail.js";
import { passwordReset, verifyEmail } from "../utils/mailTemplates.js";
import {
  LINK_USED,
  passwordTail,
  replacePassword,
  signLink,
  userOfPasswordLink,
  verifyLink
} from "../utils/links.js";
import { serverError } from "../utils/http.js";
import { clearSession, issueSession } from "../utils/session.js";
import { schemas, validate } from "../utils/validate.js";
import {
  RegExpMatcher,
  englishDataset,
  englishRecommendedTransformers
} from "obscenity";

const matcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers
});

const router = express.Router();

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
    if (matcher.hasMatch(username)) {
      return res
        .status(400)
        .json({ errors: [{ msg: "Username contains profanities." }] });
    }

    try {
      const hashedPassword = await bcrypt.hash(password, 10);
      await User.create({
        email,
        username,
        password: hashedPassword,
        previousPasswords: [hashedPassword],
        verified: false,
        chatBan: false,
        gameBan: false,
        role: "user"
      });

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

      const mailSent = await sendVerificationMail(username);

      res.status(201).json({ message: "User registered", mailSent });
    } catch (err) {
      // MongoDB error 11000 is for duplicate keys
      if (err.code === 11000) {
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
    const user = await User.findOne({ username });
    if (!user) return res.status(401).json({ error: "No User Found" });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ error: "Wrong Password" });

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

    issueSession(res, user);

    res.json({
      email: user.email,
      verified: user.verified,
      role: user.role || "user",
      chatBan: user.chatBan,
      gameBan: user.gameBan
    });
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
      const user = await User.findOne({ email });
      if (!user) {
        return res
          .status(404)
          .json({ error: "No user found with that email address." });
      } else {
        const token = signLink(
          "reset",
          { sub: String(user._id), ph: passwordTail(user), email: user.email },
          "10m"
        );
        const link = `${process.env.FRONTEND_URL}/auth/forgotpassword#token=${token}`;

        // Nothing was written: a mail that cannot go out is the failure itself.
        const sent = await mailer.sendMail({
          to: user.email,
          ...passwordReset({ username: user.username, link })
        });
        if (!sent) return serverError(res, new Error("reset mail not sent"));

        return res
          .status(200)
          .json({ message: "Password reset link sent to your email." });
      }
    } catch (err) {
      return serverError(res, err);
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
      // Nothing was written: a mail that cannot go out is the failure itself.
      if (!(await sendVerificationMail(username)))
        throw new Error("verification mail not sent");
      res.status(200).json({ message: "Verification email sent successfully" });
    } catch (err) {
      serverError(res, err, "Error sending verification email");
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

// Mails the verification link; true when it was delivered. Throws when the user is missing or already verified.
const sendVerificationMail = async (username) => {
  const user = await User.findOne({ username });

  if (!user) {
    throw new Error("User not found");
  }

  if (user.verified) {
    throw new Error("User is already verified");
  }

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
