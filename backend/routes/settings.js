import express from "express";
import User from "../models/User.js";
import Profile from "../models/Profile.js";
import Friend from "../models/Friend.js";
import { ADMIN_ADDRESS, mailer } from "../utils/mail.js";
import {
  changeEmailLink,
  changePasswordLink,
  contactInquiry,
  contactReceipt,
  deleteAccountLink,
  emailChangeNotice
} from "../utils/mailTemplates.js";
import {
  LINK_USED,
  passwordTail,
  replaceEmail,
  signLink,
  verifyLink
} from "../utils/links.js";
import { replacePassword } from "../utils/password.js";
import { isDuplicateKey, serverError } from "../utils/http.js";
import { closeUserSockets } from "../utils/revoke.js";
import {
  clearSession,
  resolveSession,
  sessionCookieName
} from "../utils/session.js";
import {
  pictureUrl,
  respondInvalid,
  schemas,
  validate
} from "../utils/validate.js";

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

  const picture = pictureUrl.safeParse(profilePictureUrl);
  if (!picture.success) return respondInvalid(res, picture.error);

  try {
    const user = await Profile.findOneAndUpdate(
      { username },
      { $set: { profilePicture: picture.data } },
      { returnDocument: "after" }
    );

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({
      message: "Profile picture updated successfully",
      profilePicture: user.profilePicture
    });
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
    // Nothing was written: a mail that cannot go out is the failure itself.
    const sent = await mailer.sendMail({
      to: user.email,
      ...changePasswordLink({ username, link: verificationLink })
    });
    if (!sent) return serverError(res, new Error("mail not sent"));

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
      const delivered = await mailer.sendAll([
        {
          to: newEmail,
          ...changeEmailLink({ username, link: verificationLink })
        },
        // Send notification email to the old email
        { to: user.email, ...emailChangeNotice({ username }) }
      ]);
      if (!delivered) return serverError(res, new Error("mail not sent"));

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
    const sent = await mailer.sendMail({
      to: user.email,
      ...deleteAccountLink({ username, link: verificationLink })
    });
    if (!sent) return serverError(res, new Error("mail not sent"));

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
    if (isDuplicateKey(err))
      return res.status(400).json({ error: "Email is already in use" });
    return serverError(res, err);
  }
});

router.post(
  "/contact",
  validate({ body: schemas.contact }),
  async (req, res) => {
    const { name, email, subject, message } = req.body;

    if (!name) {
      return res.status(400).json({ message: "Name is required" });
    } else if (!subject) {
      return res.status(400).json({ message: "Subject is required" });
    } else if (!message) {
      return res.status(400).json({ message: "Message is required" });
    }

    try {
      // The route is open to visitors; a signed-in sender is identified by the session, never by the body.
      const session = await resolveSession(req.cookies?.[sessionCookieName()]);
      const account = session?.user ?? null;

      const inquirySent = await mailer.sendMail({
        to: ADMIN_ADDRESS,
        ...contactInquiry({
          name,
          account: account?.username ?? null,
          email: account?.email ?? email,
          subject,
          text: message
        })
      });
      if (!inquirySent)
        return serverError(
          res,
          new Error("inquiry mail not sent"),
          "Failed to send message. Please try again later."
        );

      // Only a verified user's own address gets a copy: the body names no recipient, and the
      // address of an unverified account is whatever its owner typed.
      const mailSent = account?.verified
        ? await mailer.sendMail({
            to: account.email,
            optional: true,
            ...contactReceipt({ name, subject, text: message })
          })
        : true;

      return res
        .status(200)
        .json({ message: "Message sent successfully", mailSent });
    } catch (error) {
      return serverError(
        res,
        error,
        "Failed to send message. Please try again later."
      );
    }
  }
);

export default router;
