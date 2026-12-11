import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import UsedToken from "../models/UsedToken.js";
import Profile from "../models/Profile.js";
import authenticate from "./authMiddleware.js";
import { closeUserSockets } from "../utils/revoke.js";
import { clearSession, issueSession } from "../utils/session.js";
import { schemas, validate } from "../utils/validate.js";
import sendEmail from "../utils/email.js";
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

const forgotGuards = [validate({ body: schemas.forgotPassword })];
const verifyMailGuards = [validate({ body: schemas.sendVerification })];

// Authentication
router.get("/verify-token", authenticate, (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: "User not authenticated" });
  }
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

      await emailVerificationToken(username, req, res);

      res.status(201).json({ message: "User registered" });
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

      res.status(500).json({ error: err.message });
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
    res.status(500).json({ error: err.message });
  }
});

// Logout
router.post("/logout", (req, res) => {
  clearSession(res);
  res.status(200).json({ message: "Logged out successfully" });
});

// Forgot Password
router.post("/forgotpassword", forgotGuards, async (req, res) => {
  const { email } = req.body;
  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res
        .status(404)
        .json({ error: "No user found with that email address." });
    } else {
      const token = jwt.sign(
        {
          email: email,
          purpose: "passwordReset"
        },
        process.env.JWT_SECRET,
        { expiresIn: "10m" }
      );
      const link = `${process.env.FRONTEND_URL}/auth/forgotpassword?token=${token}`;

      const emailContent = `
        <p>Hello ${user.username},</p>
        <p>To reset your password, click the link below:</p>
        <p><a href="${link}">Reset Password</a></p>
        <p>This link will expire in 10 minutes.</p>
      `;

      await sendEmail(email, "Password Reset Request", "", emailContent);

      return res
        .status(200)
        .json({ message: "Password reset link sent to your email." });
    }
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Verify Password Reset Token
router.post("/verifyreset", async (req, res) => {
  const { token } = req.body;

  // Check if token has been used before
  const usedToken = await UsedToken.findOne({ token });
  if (usedToken) {
    return res
      .status(400)
      .json({ message: "This token has already been used." });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const { email, purpose } = decoded;
    if (purpose !== "passwordReset") {
      return res.status(400).json({ error: "Invalid token purpose" });
    } else {
      return res.status(200).json({ email });
    }
  } catch (err) {
    return res.status(400).json({ error: "Invalid or expired token", err });
  }
});

// Reset password
router.post(
  "/resetpassword",
  validate({ body: schemas.resetPassword }),
  async (req, res) => {
    const { token, password } = req.body;

    try {
      const alreadyUsed = await UsedToken.findOne({ token });
      if (alreadyUsed)
        return res
          .status(400)
          .json({ error: "This token has already been used." });

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const { email, purpose } = decoded;
      if (purpose !== "passwordReset")
        return res.status(400).json({ error: "Invalid token purpose." });

      const user = await User.findOne({ email });
      if (!user) return res.status(404).json({ error: "User not found." });

      // Check if password has been used before
      for (const prevPassword of user.previousPasswords) {
        const isMatch = await bcrypt.compare(password, prevPassword);
        if (isMatch)
          return res.status(400).json({
            errors: [
              {
                msg: "Your new password cannot be the same as your last 3 passwords."
              }
            ]
          });
      }

      // Save used token to prevent reuse
      await UsedToken.create({
        token,
        usedAt: new Date()
      });

      const hashedPassword = await bcrypt.hash(password, 10);
      user.password = hashedPassword;
      user.previousPasswords.push(hashedPassword);
      if (user.previousPasswords.length > 3) {
        user.previousPasswords.shift();
      }

      user.tokenVersion += 1;
      await user.save();
      closeUserSockets(user.username);
      clearSession(res);
      return res.status(200).json({ message: "Password reset successfully." });
    } catch (err) {
      return res.status(400).json({ error: "Invalid or expired token.", err });
    }
  }
);

// Request Verification Email
router.post("/send-verification-email", verifyMailGuards, async (req, res) => {
  const { username } = req.body;

  try {
    await emailVerificationToken(username, req, res);
    res.status(200).json({ message: "Verification email sent successfully" });
  } catch (err) {
    console.error("Error sending verification email:", err);
    res.status(500).json({
      message: "Error sending verification email",
      error: err.message
    });
  }
});

// Email Verification API
router.get("/verify", async (req, res) => {
  const { token } = req.query;

  // Check if token has been used before
  const usedToken = await UsedToken.findOne({ token });
  if (usedToken) {
    return res
      .status(400)
      .json({ message: "This token has already been used." });
  }

  try {
    const decodedToken = jwt.verify(token, process.env.JWT_SECRET);

    const { userId } = decodedToken;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    user.verified = true;
    await user.save();

    // Save used token to prevent reuse
    await UsedToken.create({
      token,
      usedAt: new Date()
    });

    return res.status(200).json({ message: "User verified successfully!" });
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error verifying token", error: err.message });
  }
});

// Helper function to send email verification token
const emailVerificationToken = async (username, _req, _res) => {
  const user = await User.findOne({ username });

  if (!user) {
    throw new Error("User not found");
  }

  if (user.verified) {
    throw new Error("User is already verified");
  }

  const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, {
    expiresIn: "1h"
  });

  const verificationUrl = `${process.env.FRONTEND_URL}/settings/verify-action?action=verify&token=${token}`;
  const emailContent = `
    <p>Hello ${user.username},</p>
    <p>To verify your email address, click the link below:</p>
    <p><a href="${verificationUrl}">Verify Email</a></p>
    <p>This link will expire in 1 hour.</p>
  `;

  await sendEmail(
    user.email,
    "Please verify your email address",
    "",
    emailContent
  );
};

export default router;
