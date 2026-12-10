import express from "express";
import Friend from "../models/Friend.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import {
  assertCanChangeRole,
  assertCanModerate,
  requireVerifiedPlayer,
  STAFF_ROLES,
  staff
} from "./authMiddleware.js";
import User from "../models/User.js";
import { closeUserSockets } from "../utils/revoke.js";
import { ADMIN_ADDRESS, mailer } from "../utils/mail.js";
import {
  banForAdmin,
  banNotice,
  reportConfirmation,
  reportForAdmin
} from "../utils/mailTemplates.js";
import {
  escapeRegex,
  moderationSchemas,
  REPORT_REASONS,
  reportSchema,
  schemas,
  validate
} from "../utils/validate.js";

const router = express.Router();

const reportGuards = [requireVerifiedPlayer, validate({ body: reportSchema })];

// Get users from query
router.get(
  "/search-profiles",
  validate({ query: schemas.profileSearch }),
  async (req, res) => {
    const query = req.query.query || "";

    try {
      if (!query) return res.json([]);

      // shortcut: a case-insensitive prefix walks the username index range without a bound; switch to a lowercase key if the user table outgrows that.
      const matchingUsers = await User.find({
        username: { $regex: `^${escapeRegex(query)}`, $options: "i" }
      })
        .select("username")
        .lean()
        .limit(10);

      res.json(matchingUsers);
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

// Helper function to extract stats from leaderboard stats
function extractStats(stats = {}) {
  const correct = Number(stats.correct) || 0;
  const total = Number(stats.total) || 0;
  const wonMatches = Number(stats.wonMatches) || 0;
  const totalMatches = Number(stats.totalMatches) || 0;
  const score = Number(stats.score) || 0;

  return {
    correctAnswer: correct,
    totalAnswer: total,
    correctRate:
      total === 0 ? "0.00%" : `${((correct / total) * 100).toFixed(2)}%`,
    wonMatches: wonMatches,
    totalMatches: totalMatches,
    winRate:
      totalMatches === 0
        ? "0.00%"
        : `${((wonMatches / totalMatches) * 100).toFixed(2)}%`,
    score: score.toLocaleString("en-US")
  };
}

// Retrieve friend info of user
router.get("/:username", async (req, res) => {
  const { username } = req.params;

  try {
    const results = await Profile.aggregate([
      { $match: { username } },

      {
        $lookup: {
          from: "friends",
          localField: "username",
          foreignField: "from",
          as: "outgoingFriends"
        }
      },

      {
        $lookup: {
          from: "friends",
          localField: "username",
          foreignField: "to",
          as: "incomingFriends"
        }
      },

      {
        $addFields: {
          outgoingUsernames: {
            $map: {
              input: "$outgoingFriends",
              as: "of",
              in: "$$of.to"
            }
          },
          incomingUsernames: {
            $map: {
              input: "$incomingFriends",
              as: "inf",
              in: "$$inf.from"
            }
          }
        }
      },

      // Mutual friend logic
      {
        $addFields: {
          mutualUsernames: {
            $setIntersection: ["$incomingUsernames", "$outgoingUsernames"]
          }
        }
      },

      // Obtain username and profile picture of mutual friends
      {
        $lookup: {
          from: "profiles",
          let: { mutuals: "$mutualUsernames" },
          pipeline: [
            { $match: { $expr: { $in: ["$username", "$$mutuals"] } } },
            { $project: { username: 1, profilePicture: 1 } },
            { $limit: 10 }
          ],
          as: "mutualProfiles"
        }
      },

      {
        $lookup: {
          from: "users",
          localField: "username",
          foreignField: "username",
          as: "userInfo"
        }
      },
      {
        $addFields: {
          role: { $arrayElemAt: ["$userInfo.role", 0] },
          email: { $arrayElemAt: ["$userInfo.email", 0] },
          verified: { $arrayElemAt: ["$userInfo.verified", 0] },
          chatBan: { $arrayElemAt: ["$userInfo.chatBan", 0] },
          gameBan: { $arrayElemAt: ["$userInfo.gameBan", 0] }
        }
      },

      {
        $project: {
          _id: 1,
          username: 1,
          email: 1,
          verified: 1,
          gameBan: 1,
          chatBan: 1,
          currency: 1,
          profilePicture: 1,
          role: 1,
          leaderboardStats: 1,
          friends: "$mutualProfiles"
        }
      }
    ]);

    if (!results.length) {
      return res.status(404).json({ message: "Profile not found" });
    }

    const profile = results[0];

    const classicStats =
      profile.leaderboardStats?.classic?.overall?.overall ?? {};
    const knowledgeStats =
      profile.leaderboardStats?.knowledge?.overall?.overall ?? {};

    const viewer = req.user.username;
    const seesPrivate =
      viewer === username || STAFF_ROLES.includes(req.user.role);

    // A banned player's profile is for the player and staff only.
    if (profile.gameBan && !seesPrivate)
      return res.status(403).json({ message: "User is banned" });

    // Both directions at once, through the unique (from, to) index.
    const requests = await Friend.find({
      $or: [
        { from: viewer, to: username },
        { from: username, to: viewer }
      ]
    }).lean();
    const requestSent = requests.some((r) => r.from === viewer);
    const requestReceived = requests.some((r) => r.to === viewer);

    // Account details and moderation state belong to the owner and to staff.
    const privateFields = seesPrivate
      ? {
          email: profile.email,
          verified: profile.verified,
          role: profile.role,
          chatBan: profile.chatBan,
          gameBan: profile.gameBan
        }
      : {};

    return res.status(200).json({
      _id: profile._id,
      username: profile.username,
      currency: profile.currency,
      profilePicture: profile.profilePicture,
      friends: profile.friends,
      isFriend: requestSent && requestReceived,
      requestSent,
      requestReceived,
      ...privateFields,
      classicStats: extractStats(classicStats),
      knowledgeStats: extractStats(knowledgeStats)
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// An account stored without a role is a user; a bare `role: "user"` filter would never match it.
const roleIs = (role = "user") =>
  role === "user" ? { $in: ["user", null] } : role;

/** Sets the role and bumps the token version. Returns the reason it was refused, or null. */
async function applyRole(target, newRole) {
  // Conditional on the role the caller's checks read: a concurrent change makes this a no-op.
  const changed = await User.findOneAndUpdate(
    { _id: target._id, role: roleIs(target.role) },
    { $set: { role: newRole }, $inc: { tokenVersion: 1 } }
  );
  if (!changed) return "Role changed meanwhile, retry";
  closeUserSockets(target.username);

  // Demote first, then look: two concurrent demotions cannot both pass a check made beforehand.
  if (
    target.role === "superadmin" &&
    !(await User.exists({ role: "superadmin" }))
  ) {
    await User.updateOne(
      { _id: target._id, role: newRole },
      // Versions only go up: lowering one would make a cookie signed out by the demotion valid again.
      { $set: { role: target.role }, $inc: { tokenVersion: 1 } }
    );
    return "The last superadmin cannot be demoted";
  }
  return null;
}

/** Flips a ban flag after the moderation check. Null: no such user, or already in that state. */
async function setBan(actor, username, field, unban) {
  const target = await User.findOne({ username }, "role").lean();
  if (!target) return null;
  assertCanModerate(actor, target);

  // Conditional on the role just checked: a concurrent promotion makes this a no-op.
  return User.findOneAndUpdate(
    { _id: target._id, role: roleIs(target.role), [field]: unban },
    { $set: { [field]: !unban } },
    { returnDocument: "after" }
  );
}

// Update user roles
router.put(
  "/updaterole/:username",
  staff,
  validate({ body: moderationSchemas.updateRole }),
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

      const conflict = await applyRole(target, targetRole);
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

// Get profile match history
router.get("/matchhistory/:username", async (req, res) => {
  try {
    const { username } = req.params;

    const profile = await Profile.findOne(
      { username },
      { _id: 0, matchHistory: 1 }
    );

    if (!profile) {
      return res.status(404).json({ message: "Profile not found." });
    }

    return res.status(200).json({
      message: "Successfully retrieved match history.",
      matchHistory: profile.matchHistory.reverse()
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

router.post("/report", reportGuards, async (req, res) => {
  try {
    const { reported, source, lobbyId, reasons } = req.body;
    const { username, email } = req.user;

    if (reported === username) {
      return res.status(400).json({ message: "You cannot report yourself." });
    }

    // One open report per reporter: the filter makes the check and the write a single atomic step.
    const reportKey = `reports.${username}`;
    const updatedUser = await Profile.findOneAndUpdate(
      { username: reported, [reportKey]: { $exists: false } },
      { $set: { [reportKey]: [...new Set(reasons)] } },
      { returnDocument: "after" }
    );
    if (!updatedUser) {
      const exists = await Profile.exists({ username: reported });
      return exists
        ? res.status(409).json({
            message:
              "You already have an open report on this user. An admin will review it."
          })
        : res.status(404).json({ message: "User not found." });
    }

    // The reported user's lobby messages (null when the report has no lobby to read)
    let chat = null;
    if (source !== "profile" && lobbyId) {
      const lobby = await Lobby.findOne({ lobbyId });
      if (lobby?.chatMessages)
        chat = lobby.chatMessages.filter((m) => m.sender === reported);
    }

    const reports = Object.values(updatedUser.reports);
    const reportCount = REPORT_REASONS.map(
      (reason) =>
        `${reason}: ${reports.filter((report) => report.includes(reason)).length}`
    );
    const details = { reported, reporter: username, source, reasons, chat };
    const mailSent = await mailer.sendAll([
      {
        to: ADMIN_ADDRESS,
        ...reportForAdmin({ ...details, counts: reportCount })
      },
      { to: email, ...reportConfirmation(details) }
    ]);

    return res
      .status(200)
      .json({ message: "Report submitted successfully.", mailSent });
  } catch (err) {
    console.error("Error handling report:", err);
    return res.status(500).json({ message: "Server error." });
  }
});

router.get("/manage/:username", staff, async (req, res) => {
  try {
    const { username: manageUsername } = req.params;

    const userDoc = await User.aggregate([
      { $match: { username: manageUsername } },
      {
        $lookup: {
          from: "profiles",
          pipeline: [
            { $match: { username: manageUsername } },
            { $project: { profilePicture: 1 } }
          ],
          as: "profileInfo"
        }
      },
      {
        $addFields: {
          profilePicture: { $first: "$profileInfo.profilePicture" }
        }
      },
      {
        $project: {
          username: 1,
          profilePicture: 1,
          role: 1,
          verified: 1,
          chatBan: 1,
          gameBan: 1
        }
      }
    ]);

    if (userDoc.length === 0) {
      return res.status(400).json({ message: "User not found." });
    }

    const { _id, ...managed } = userDoc[0];
    assertCanModerate(
      req.user,
      { _id, role: managed.role },
      { allowPeer: req.user.role === "superadmin" }
    );

    return res.status(200).json(managed);
  } catch (err) {
    if (err.status)
      return res.status(err.status).json({ message: err.message });
    console.error("Error fetching user:", err);
    return res.status(500).json({ message: "Server error." });
  }
});

router.post(
  "/ban",
  staff,
  validate({ body: moderationSchemas.ban }),
  async (req, res) => {
    try {
      const { bannedUser, reason, unban } = req.body; // unban = true if unbanning user
      const { username } = req.user;

      const userDoc = await setBan(req.user, bannedUser, "gameBan", unban);

      if (!userDoc) {
        return res.status(400).json({
          message: `User not found or user already ${unban && "un"}banned.`
        });
      }
      if (!unban) closeUserSockets(bannedUser);
      const details = {
        kind: "game",
        unban,
        bannedUser,
        bannedBy: username,
        reason
      };
      const mailSent = await mailer.sendAll([
        { to: ADMIN_ADDRESS, ...banForAdmin(details) },
        { to: userDoc.email, ...banNotice(details) }
      ]);

      return res
        .status(200)
        .json({ message: "User banned successfully.", mailSent });
    } catch (err) {
      if (err.status)
        return res.status(err.status).json({ message: err.message });
      console.error("Error handling ban:", err);
      return res.status(500).json({ message: "Server error." });
    }
  }
);

router.post(
  "/chatban",
  staff,
  validate({ body: moderationSchemas.ban }),
  async (req, res) => {
    try {
      const { bannedUser, reason, unban } = req.body; // unban = true if unbanning user
      const { username } = req.user;

      const userDoc = await setBan(req.user, bannedUser, "chatBan", unban);

      if (!userDoc) {
        return res.status(400).json({
          message: `User not found or user already chat ${unban && "un"}banned.`
        });
      }

      const details = {
        kind: "chat",
        unban,
        bannedUser,
        bannedBy: username,
        reason
      };
      const mailSent = await mailer.sendAll([
        { to: ADMIN_ADDRESS, ...banForAdmin(details) },
        { to: userDoc.email, ...banNotice(details) }
      ]);

      return res
        .status(200)
        .json({ message: "User chat banned successfully.", mailSent });
    } catch (err) {
      if (err.status)
        return res.status(err.status).json({ message: err.message });
      console.error("Error handling ban:", err);
      return res.status(500).json({ message: "Server error." });
    }
  }
);

export default router;
