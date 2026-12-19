import express from "express";
import Profile from "../models/Profile.js";
import {
  assertCanModerate,
  requireVerifiedPlayer,
  staff
} from "./authMiddleware.js";
import User from "../models/User.js";
import { reportedChat } from "../game/membership.js";
import { isStaff } from "../utils/roles.js";
import { ADMIN_ADDRESS, mailer } from "../utils/mail.js";
import { reportConfirmation, reportForAdmin } from "../utils/mailTemplates.js";
import { friendNames } from "./friend.js";
import {
  escapeRegex,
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

// The shown statistics of one game format, over every mode and category.
const overallStats = (profile, format) =>
  extractStats(profile.leaderboardStats?.[format]?.overall?.overall ?? {});

// Account details and moderation state, for the owner and staff. Named one by one, so a field
// the query gains is not sent unnoticed.
const privateFields = ({ email, verified, role, chatBan, gameBan }) => ({
  email,
  verified,
  role,
  chatBan,
  gameBan
});

const isOwnerOrStaff = ({ username, role }, owner) =>
  username === owner || isStaff(role);

// A banned player's profile and match history are for the player and staff only.
const hiddenByBan = (account, viewer, owner) =>
  Boolean(account?.gameBan) && !isOwnerOrStaff(viewer, owner);
const BANNED_REPLY = { message: "User is banned" };

// Retrieve friend info of user
router.get("/:username", async (req, res) => {
  const { username } = req.params;

  try {
    const [profile, account] = await Promise.all([
      Profile.findOne(
        { username },
        "username currency profilePicture leaderboardStats"
      ).lean(),
      User.findOne(
        { username },
        "email verified role chatBan gameBan -_id"
      ).lean()
    ]);

    if (!profile) {
      return res.status(404).json({ message: "Profile not found" });
    }

    const viewer = req.user.username;
    const seesPrivate = isOwnerOrStaff(req.user, username);

    if (hiddenByBan(account, req.user, username))
      return res.status(403).json(BANNED_REPLY);

    const names = await friendNames(username);
    const friends = await Profile.find(
      { username: { $in: names.mutual } },
      "username profilePicture"
    )
      // Longest-standing accounts first; the username index would otherwise pick the ten by name.
      .sort({ _id: 1 })
      .limit(10)
      .lean();
    const requestSent = names.incoming.has(viewer);
    const requestReceived = names.outgoing.has(viewer);

    return res.status(200).json({
      _id: profile._id,
      username: profile.username,
      currency: profile.currency,
      profilePicture: profile.profilePicture,
      friends,
      isFriend: requestSent && requestReceived,
      requestSent,
      requestReceived,
      ...(seesPrivate && privateFields(account ?? {})),
      classicStats: overallStats(profile, "classic"),
      knowledgeStats: overallStats(profile, "knowledge")
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Get profile match history
router.get("/matchhistory/:username", async (req, res) => {
  try {
    const { username } = req.params;

    const [profile, account] = await Promise.all([
      Profile.findOne({ username }, { _id: 0, matchHistory: 1 }),
      User.findOne({ username }, "gameBan -_id").lean()
    ]);

    if (!profile) {
      return res.status(404).json({ message: "Profile not found." });
    }

    if (hiddenByBan(account, req.user, username))
      return res.status(403).json(BANNED_REPLY);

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
      { username: { $eq: reported }, [reportKey]: { $exists: false } },
      { $set: { [reportKey]: [...new Set(reasons)] } },
      { returnDocument: "after" }
    );
    if (!updatedUser) {
      const exists = await Profile.exists({ username: { $eq: reported } });
      return exists
        ? res.status(409).json({
            message:
              "You already have an open report on this user. An admin will review it."
          })
        : res.status(404).json({ message: "User not found." });
    }

    // The reported user's lobby messages, from a lobby the reporter plays in; for the admins alone.
    const chat =
      source !== "profile" && lobbyId
        ? await reportedChat(reported, lobbyId, username)
        : null;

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
      { to: email, ...reportConfirmation({ ...details, chat: null }) }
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
    const { username } = req.params;

    const [account, profile] = await Promise.all([
      User.findOne(
        { username },
        "username role verified chatBan gameBan"
      ).lean(),
      Profile.findOne({ username }, "profilePicture").lean()
    ]);

    if (!account) {
      return res.status(400).json({ message: "User not found." });
    }

    const { _id, ...managed } = account;
    assertCanModerate(
      req.user,
      { _id, role: managed.role },
      { allowPeer: req.user.role === "superadmin" }
    );

    return res
      .status(200)
      .json({ ...managed, profilePicture: profile?.profilePicture });
  } catch (err) {
    if (err.status)
      return res.status(err.status).json({ message: err.message });
    console.error("Error fetching user:", err);
    return res.status(500).json({ message: "Server error." });
  }
});

export default router;
