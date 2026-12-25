import express from "express";
import { z } from "zod";
import Profile from "../models/Profile.js";
import {
  assertCanModerate,
  requireVerifiedPlayer,
  staff
} from "./authMiddleware.js";
import User from "../models/User.js";
import { reportedChat } from "../game/membership.js";
import {
  PROGRESSION,
  emptyProgress,
  isCount,
  ladderAfter,
  levelCost,
  prestige,
  standingOf
} from "../game/progression.js";
import { emitBalance } from "../game/roomEmits.js";
import { BADGE_FIELDS, badgeOf, rebadgeLobbies } from "../game/playerBadge.js";
import { FOLDED_COINS, balanceOf } from "../game/wallet.js";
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
const prestigeGuards = [
  requireVerifiedPlayer,
  validate({ body: z.strictObject({}) })
];
// Times a prestige is worked out again after another write of the account got in first.
const PRESTIGE_ATTEMPTS = 10;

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

// Retrieve friend info of user
router.get("/:username", async (req, res) => {
  const { username } = req.params;

  try {
    const [profile, account] = await Promise.all([
      // `coins` is computed by the database, so it already counts an unfolded `currency`.
      Profile.findOne(
        { username },
        {
          username: 1,
          coins: FOLDED_COINS,
          profilePicture: 1,
          leaderboardStats: 1,
          progress: 1,
          "cosmetics.equipped": 1
        }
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
    const seesPrivate = viewer === username || isStaff(req.user.role);

    // A banned player's profile is for the player and staff only.
    if (account?.gameBan && !seesPrivate)
      return res.status(403).json({ message: "User is banned" });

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

    const standing = standingOf(profile);
    return res.status(200).json({
      _id: profile._id,
      username: profile.username,
      currency: balanceOf(profile),
      profilePicture: profile.profilePicture,
      ...standing,
      ...ladderAfter(standing.prestige),
      friends,
      isFriend: requestSent && requestReceived,
      requestSent,
      requestReceived,
      ...(seesPrivate && {
        coins: profile.coins,
        ...privateFields(account ?? {})
      }),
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

const refusal = (status, message) => ({ status, body: { message } });

/**
 * Takes the next prestige and pays its rewards once. The write applies only to the progress it was
 * worked out from, so a settlement or a second request that lands in between is read again instead
 * of being overwritten. Only the fields a prestige changes are written: the day's count stays.
 */
async function takePrestige(username) {
  for (let attempt = 0; attempt < PRESTIGE_ATTEMPTS; attempt++) {
    const read = await Profile.findOne({ username }, { progress: 1 }).lean();
    if (!read) return refusal(404, "Profile not found.");
    const before = { ...emptyProgress(), ...read.progress };
    if (before.prestige >= PROGRESSION.MAX_PRESTIGE)
      return refusal(409, "Already at the highest prestige.");
    // a count the match rules refuse would be written on, one higher
    const next = isCount(before.prestige) ? prestige(before) : null;
    if (!next) return refusal(409, "Not ready to prestige.");
    const { level, xp, prestige: taken } = next.state;
    const profile = await Profile.findOneAndUpdate(
      // null also matches a record that stores no version yet
      { username, "progress.v": read.progress?.v ?? null },
      {
        $set: {
          "progress.level": level,
          "progress.xp": xp,
          "progress.prestige": taken,
          "progress.v": (before.v ?? 0) + 1
        },
        $inc: { "coins.earned": next.rewards.coins },
        $addToSet: { "cosmetics.owned": { $each: next.rewards.unlocks } }
      },
      {
        returnDocument: "after",
        projection: { coins: 1, currency: 1, ...BADGE_FIELDS }
      }
    ).lean();
    if (profile)
      return {
        status: 200,
        badge: badgeOf(profile),
        body: {
          level,
          xp,
          xpToNext: levelCost(level),
          prestige: taken,
          currency: balanceOf(profile),
          coins: next.rewards.coins,
          unlocks: next.rewards.unlocks
        }
      };
  }
  return refusal(503, "Try again.");
}

router.post("/prestige", prestigeGuards, async (req, res) => {
  const { username } = req.user;
  let taken;
  try {
    taken = await takePrestige(username);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error." });
  }
  const { status, body, badge } = taken;
  if (status === 200) {
    emitBalance(username, body.currency);
    await rebadgeLobbies(username, badge);
  }
  return res.status(status).json(body);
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
