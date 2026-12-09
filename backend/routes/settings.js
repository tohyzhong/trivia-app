import express from "express";
import User from "../models/User.js";
import Profile from "../models/Profile.js";
import Friend from "../models/Friend.js";
import {
  LINK_USED,
  passwordTail,
  replaceEmail,
  replacePassword,
  signLink,
  verifyLink
} from "../utils/links.js";
import { serverError } from "../utils/http.js";
import sendEmail from "../utils/email.js";
import { closeUserSockets } from "../utils/revoke.js";
import { clearSession } from "../utils/session.js";
import { schemas, validate } from "../utils/validate.js";

const router = express.Router();

const verifyActionGuard = validate({ body: schemas.verifyAction });

const LAST_SUPERADMIN = {
  status: 409,
  body: { message: "The last superadmin cannot be deleted" }
};

/**
 * Deletes the user a delete-account link is bound to. Deletes first, then looks: two concurrent
 * deletions of the last superadmins cannot both pass a check made beforehand, and the one that
 * finds none left puts its account back. Returns `{ status, body }` for the failure to send, or
 * the deleted user.
 */
async function deleteUser(claims) {
  const user = await User.findOneAndDelete({
    _id: claims.sub,
    email: claims.email
  });
  if (!user) return LINK_USED;
  if (
    user.role === "superadmin" &&
    !(await User.exists({ role: "superadmin" }))
  ) {
    await User.create(user.toObject());
    return LAST_SUPERADMIN;
  }
  closeUserSockets(user.username);
  return user;
}

// Change Profile Picture
router.post("/update-profile-picture", async (req, res) => {
  const { username, profilePictureUrl } = req.body;

  if (req.user.username !== username)
    return res.status(403).json({ message: "Request Unauthorised." });

  try {
    const user = await Profile.findOneAndUpdate(
      { username },
      { $set: { profilePicture: profilePictureUrl } },
      { new: true }
    );

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({ message: "Profile picture updated successfully", user });
  } catch (err) {
    serverError(res, err);
  }
});

// Change Password
router.post("/change-password", async (req, res) => {
  const { username } = req.body;

  if (req.user.username !== username)
    return res.status(403).json({ message: "Request Unauthorised." });

  try {
    const user = await User.findOne({ username });
    if (!user) return res.status(404).json({ error: "User not found" });

    const token = signLink(
      "change-password",
      { sub: String(user._id), ph: passwordTail(user), email: user.email },
      "1h"
    );

    const verificationLink = `${process.env.FRONTEND_URL}/settings/verify-action?action=change-password#token=${token}`;
    const emailContent = `
      <p>Hi ${username},</p>
      <p>Click <a href="${verificationLink}">here</a> to change your password.</p>
    `;

    await sendEmail(
      user.email,
      "Change Password Verification",
      "",
      emailContent
    );

    res.json({ message: "Verification email sent to change password" });
  } catch (err) {
    serverError(res, err);
  }
});

// Change Email
router.post(
  "/change-email",
  validate({ body: schemas.changeEmail }),
  async (req, res) => {
    const { username, newEmail } = req.body;

    if (req.user.username !== username)
      return res.status(403).json({ message: "Request Unauthorised." });

    try {
      const user = await User.findOne({ username });
      if (!user) return res.status(404).json({ error: "User not found" });

      const token = signLink(
        "change-email",
        {
          sub: String(user._id),
          email: user.email,
          ph: passwordTail(user),
          newEmail
        },
        "1h"
      );

      // Send verification email to the new email
      const verificationLink = `${process.env.FRONTEND_URL}/settings/verify-action?action=change-email#token=${token}`;
      const emailContentNew = `
        <p>Hi ${username},</p>
        <p>Click <a href="${verificationLink}">here</a> to verify your new email address.</p>
      `;
      await sendEmail(
        newEmail,
        "Change Email Verification",
        "",
        emailContentNew
      );

      // Send notification email to the old email
      const emailContentOld = `
        <p>Hi ${username},</p>
        <p>Your email address has been changed. If this was not you, please contact support.</p>
      `;
      await sendEmail(
        user.email,
        "Email Change Notification",
        "",
        emailContentOld
      );

      res.json({
        message: "Verification email sent to the new email for change"
      });
    } catch (err) {
      serverError(res, err);
    }
  }
);

// Delete Account
router.post("/delete-account", async (req, res) => {
  const { username } = req.body;

  if (req.user.username !== username)
    return res.status(403).json({ message: "Request Unauthorised." });

  try {
    const user = await User.findOne({ username });
    if (!user) return res.status(404).json({ error: "User not found" });

    const token = signLink(
      "delete-account",
      { sub: String(user._id), email: user.email },
      "1h"
    );

    const verificationLink = `${process.env.FRONTEND_URL}/settings/verify-action?action=delete-account#token=${token}`;
    const emailContent = `
      <p>Hi ${username},</p>
      <p>Click <a href="${verificationLink}">here</a> to confirm account deletion.</p>
    `;
    await sendEmail(
      user.email,
      "Delete Account Verification",
      "",
      emailContent
    );

    res.json({
      message: "Verification email sent to confirm account deletion"
    });
  } catch (err) {
    serverError(res, err);
  }
});

// Action Verification (Handling the verification links)
router.post("/verify-action", verifyActionGuard, async (req, res) => {
  const { token, action, newPassword } = req.body;

  let claims;
  try {
    claims = verifyLink(token, action);
  } catch {
    return res.status(400).json({ error: "Invalid or expired token" });
  }

  try {
    switch (action) {
      case "change-password": {
        const failure = await replacePassword(claims, newPassword);
        if (failure) return res.status(failure.status).json(failure.body);

        clearSession(res);
        return res
          .status(200)
          .json({ message: "Password changed successfully" });
      }
      case "change-email": {
        const failure = await replaceEmail(claims);
        if (failure) return res.status(failure.status).json(failure.body);

        return res.status(200).json({ message: "Email changed successfully" });
      }
      case "delete-account": {
        const user = await deleteUser(claims);
        if (user.status) return res.status(user.status).json(user.body);

        await Promise.all([
          Profile.findOneAndDelete({ username: user.username }),
          Friend.deleteMany({
            $or: [{ from: user.username }, { to: user.username }]
          })
        ]);

        clearSession(res);
        return res.json({ message: "Account deleted successfully" });
      }
      default:
        return res.status(400).json({ error: "Invalid action" });
    }
  } catch (err) {
    // The unique index on email settles two accounts racing for one address.
    if (err.code === 11000)
      return res.status(400).json({ error: "Email is already in use" });
    return serverError(res, err);
  }
});

const formatMessage = (raw) => {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
    .replace(/\n/g, "<br>");
};

router.post(
  "/contact",
  validate({ body: schemas.contact }),
  async (req, res) => {
    const { name, username, email, subject, message } = req.body;

    if (!name) {
      return res.status(400).json({ message: "Name is required" });
    } else if (!email) {
      return res.status(400).json({ message: "Email is required" });
    } else if (!subject) {
      return res.status(400).json({ message: "Subject is required" });
    } else if (!message) {
      return res.status(400).json({ message: "Message is required" });
    }

    const formattedMessage = formatMessage(message);
    const formattedSubject = formatMessage(subject);
    const formattedName = formatMessage(name);
    const formattedUsername = formatMessage(username);
    const formattedEmail = formatMessage(email);

    const userMailContent = `
    <html>
      <head>
        <style>
          body {
            font-family: Arial, sans-serif;
            margin: 0;
            padding: 0;
            background-color: #f9f9f9;
          }
          h2 {
            color: #4CAF50;
          }
          p {
            font-size: 16px;
            line-height: 1.5;
          }
          blockquote {
            border-left: 4px solid #4CAF50;
            padding-left: 15px;
            color: #555;
            font-style: italic;
          }
          footer {
            font-size: 12px;
            color: #888;
            margin-top: 20px;
          }
        </style>
      </head>
      <body>
        <h2>Thank You for Contacting Us!</h2>
        <p>Dear ${formattedName},</p>
        <p>Thank you for reaching out to Rizz Quiz! We have received your message and will get back to you as soon as possible.</p>
        
        <p><strong>Here’s a copy of your message:</strong></p>
        
        <p><strong>Subject:</strong> ${formattedSubject}</p>
        <p><strong>Message:</strong></p>
        <blockquote>
          ${formattedMessage}
        </blockquote>

        <p>If you need immediate assistance, feel free to contact us again at <a href="mailto:therizzquiz@gmail.com">therizzquiz@gmail.com</a>.</p>

        <p>Best regards,<br>The Rizz Quiz Team</p>
        <hr />
        <footer>
          <p>If you didn't send this message or think this is an error, please ignore this email.</p>
        </footer>
      </body>
    </html>
  `;

    const MailContent = `
    <html>
      <head>
        <style>
          body {
            font-family: Arial, sans-serif;
            margin: 0;
            padding: 0;
            background-color: #f9f9f9;
          }
          h2 {
            color: #4CAF50;
          }
          p {
            font-size: 16px;
            line-height: 1.5;
          }
          blockquote {
            border-left: 4px solid #4CAF50;
            padding-left: 15px;
            color: #555;
            font-style: italic;
          }
          footer {
            font-size: 12px;
            color: #888;
            margin-top: 20px;
          }
        </style>
      </head>
      <body>
        <h2>New Inquiry from ${formattedName}</h2>
        <p><strong>Username:</strong> ${formattedUsername}</p>
        <p><strong>Email:</strong> ${formattedEmail}</p>
        <p><strong>Subject:</strong> ${formattedSubject}</p>

        <p><strong>Message:</strong></p>
        <blockquote>
          ${formattedMessage}
        </blockquote>

        <p><strong>Contact Details:</strong></p>
        <p>Name: ${formattedName}</p>
        <p>Username: ${formattedUsername}</p>
        <p>Email: ${formattedEmail}</p>
        
        <p>This message was sent through the contact form on Rizz Quiz.</p>

        <p>Best regards,<br>The Rizz Quiz Team</p>
        <hr />
        <footer>
          <p>Please reply to this email if you'd like to follow up with ${formattedName}.</p>
        </footer>
      </body>
    </html>
  `;

    try {
      await sendEmail(
        email,
        `[Rizz Quiz Inquiry] ${subject}`,
        "",
        userMailContent
      );
      await sendEmail(
        "therizzquiz@gmail.com",
        `[Rizz Quiz Inquiry] ${subject}`,
        "",
        MailContent
      );

      return res.status(200).json({ message: "Message sent successfully" });
    } catch (error) {
      console.error("Error sending email:", error);
      return res
        .status(500)
        .json({ message: "Failed to send message. Please try again later." });
    }
  }
);

export default router;
