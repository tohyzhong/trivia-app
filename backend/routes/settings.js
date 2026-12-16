import express from "express";
import User from "../models/User.js";
import Profile from "../models/Profile.js";
import { deleteAccount } from "../utils/accountDeletion.js";
import { audited } from "../utils/audit.js";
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
  linkActor,
  replaceEmail,
  signBoundLink,
  signLink,
  verifyLink
} from "../utils/links.js";
import { replacePassword } from "../utils/password.js";
import { matchesPassword } from "../utils/passwordHash.js";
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

/**
 * Moves the account a change-email link is bound to onto its new address, then tells the old
 * address, outside its hourly mail cap. A notice that still fails changes nothing, but the owner
 * may not know, so it is logged. The audit row commits with the change, before that mail. Returns
 * `{ status, body }` for the failure to send, or null.
 */
async function changeEmail(req, claims, by) {
  const changed = await audited(req, async (txn, record) => {
    const moved = await replaceEmail(claims, txn);
    if (!moved.status)
      await record({
        ...by,
        action: "email_change",
        detail: `from ${claims.email} to ${claims.newEmail}`
      });
    return moved;
  });
  if (changed.status) return changed;
  closeUserSockets(changed.username);

  const notified = await mailer.sendMail({
    to: claims.email,
    security: true,
    ...emailChangeNotice({ username: changed.username })
  });
  if (!notified) console.error("Email change notice not sent");
  return null;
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
      { username: { $eq: username } },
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

const WRONG_PASSWORD = { message: "Current password is incorrect." };

/**
 * Lets a request through only when its body holds the signed-in account's current password; a
 * missing or wrong one is refused with one message. The password is dropped from the body, so
 * nothing after this sees it. Mounted after the per-account limiter, so guesses are counted.
 */
async function requireCurrentPassword(req, res, next) {
  try {
    const { currentPassword, ...body } = req.body;
    const account = await User.findById(req.user._id, "password").lean();
    if (!account || !(await matchesPassword(currentPassword, account.password)))
      return res.status(400).json(WRONG_PASSWORD);
    req.body = body;
    next();
  } catch (err) {
    serverError(res, err);
  }
}

// Change Password
router.post("/change-password", requireCurrentPassword, async (req, res) => {
  const { username } = req.body;

  if (req.user.username !== username)
    return res.status(403).json({ message: "Request Unauthorised." });

  try {
    const user = await User.findOne({ username: { $eq: username } });
    if (!user) return res.status(404).json({ error: "User not found" });

    const token = signBoundLink("change-password", user, "1h");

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
  requireCurrentPassword,
  validate({ body: schemas.changeEmail }),
  async (req, res) => {
    const { username, newEmail } = req.body;

    if (req.user.username !== username)
      return res.status(403).json({ message: "Request Unauthorised." });

    try {
      const user = await User.findOne({ username: { $eq: username } });
      if (!user) return res.status(404).json({ error: "User not found" });

      const token = signBoundLink("change-email", user, "1h", { newEmail });

      // Send verification email to the new email
      const verificationLink = `${process.env.FRONTEND_URL}/settings/verify-action?action=change-email#token=${token}`;
      const delivered = await mailer.sendMail({
        to: newEmail,
        ...changeEmailLink({ username, link: verificationLink })
      });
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
router.post("/delete-account", requireCurrentPassword, async (req, res) => {
  const { username } = req.body;

  if (req.user.username !== username)
    return res.status(403).json({ message: "Request Unauthorised." });

  try {
    const user = await User.findOne({ username: { $eq: username } });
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
    const by = await linkActor(claims);
    switch (action) {
      case "change-password": {
        const failure = await audited(req, async (txn, record) => {
          const refused = await replacePassword(claims, newPassword, txn);
          if (!refused) await record({ ...by, action: "password_change" });
          return refused;
        });
        if (failure) return res.status(failure.status).json(failure.body);
        closeUserSockets(by.target);

        clearSession(res);
        return res
          .status(200)
          .json({ message: "Password changed successfully" });
      }
      case "change-email": {
        const failure = await changeEmail(req, claims, by);
        if (failure) return res.status(failure.status).json(failure.body);

        clearSession(res);
        return res.status(200).json({ message: "Email changed successfully" });
      }
      case "delete-account": {
        const failure = await deleteAccount(req, claims);
        if (failure) return res.status(failure.status).json(failure.body);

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
