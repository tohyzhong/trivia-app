// The staff actions on an account, registered on the profile router.
import User from "../models/User.js";
import router from "./profile.js";
import { assertCanChangeRole, staff } from "./authMiddleware.js";
import { applyRole, setBan } from "../utils/moderation.js";
import { requireFreshCode, withCode } from "../utils/mfa.js";
import { ADMIN_ADDRESS, mailer } from "../utils/mail.js";
import { banForAdmin, banNotice } from "../utils/mailTemplates.js";
import { moderationSchemas, validate } from "../utils/validate.js";

const BAN_WORDS = {
  gameBan: { kind: "game", label: "", success: "User banned successfully." },
  chatBan: {
    kind: "chat",
    label: "chat ",
    success: "User chat banned successfully."
  }
};

/** The handler that sets or lifts (`unban`) the ban flag `field` and mails both sides. */
const issueBan =
  ({ field }) =>
  async (req, res) => {
    const { kind, label, success } = BAN_WORDS[field];
    try {
      const { bannedUser, reason, unban } = req.body;

      const userDoc = await setBan(req, bannedUser, field, unban, reason);

      if (!userDoc) {
        return res.status(400).json({
          message: `User not found or user already ${label}${unban ? "un" : ""}banned.`
        });
      }

      const details = {
        kind,
        unban,
        bannedUser,
        bannedBy: req.user.username,
        reason
      };
      const mailSent = await mailer.sendAll([
        { to: ADMIN_ADDRESS, ...banForAdmin(details) },
        { to: userDoc.email, ...banNotice(details) }
      ]);

      return res.status(200).json({ message: success, mailSent });
    } catch (err) {
      if (err.status)
        return res.status(err.status).json({ message: err.message });
      console.error("Error handling ban:", err);
      return res.status(500).json({ message: "Server error." });
    }
  };

const banGuards = [
  staff,
  validate({ body: withCode(moderationSchemas.ban) }),
  requireFreshCode
];

router.post("/ban", banGuards, issueBan({ field: "gameBan" }));
router.post("/chatban", banGuards, issueBan({ field: "chatBan" }));

// Update user roles
router.put(
  "/updaterole/:username",
  staff,
  validate({ body: withCode(moderationSchemas.updateRole) }),
  requireFreshCode,
  async (req, res) => {
    const { username } = req.params;
    const { role: targetRole } = req.body;

    try {
      const actor = req.user;
      const target = await User.findOne({ username });

      if (!target) {
        return res.status(404).json({ message: "User not found" });
      }

      assertCanChangeRole(actor, target, targetRole);

      const conflict = await applyRole(req, target, targetRole);
      if (conflict) return res.status(409).json({ message: conflict });

      res.json({ message: `User role changed to ${targetRole}` });
    } catch (err) {
      if (err.status)
        return res.status(err.status).json({ message: err.message });
      console.error(err);
      res.status(500).json({ message: "Server error" });
    }
  }
);
