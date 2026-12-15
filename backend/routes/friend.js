import express from "express";
import Friend from "../models/Friend.js";
import Profile from "../models/Profile.js";
import { isDuplicateKey } from "../utils/http.js";
import { schemas, validate } from "../utils/validate.js";
import { requireNotGameBanned } from "./authMiddleware.js";

const router = express.Router();

const listGuards = [validate({ body: schemas.friendsList })];
const targetGuards = [validate({ body: schemas.friendTarget })];

// Retrieve friends info
router.post("/:username/all", listGuards, async (req, res) => {
  const { username } = req.params;
  const { mutual, incoming } = req.body;

  // Mutual friends are public; who has asked to befriend a player is for that player alone.
  if (incoming && req.user.username !== username)
    return res.status(403).json({ message: "Request Unauthorised." });

  try {
    const results = await Friend.aggregate([
      {
        $facet: {
          outgoing: [
            { $match: { from: username } },
            { $project: { user: "$to", _id: 0 } }
          ],
          incoming: [
            { $match: { to: username } },
            { $project: { user: "$from", _id: 0 } }
          ]
        }
      },
      {
        $project: {
          outgoingUsernames: "$outgoing.user",
          incomingUsernames: "$incoming.user"
        }
      },
      {
        $addFields: {
          mutualUsernames: {
            $setIntersection: ["$outgoingUsernames", "$incomingUsernames"]
          },
          incomingRequests: {
            $setDifference: ["$incomingUsernames", "$outgoingUsernames"]
          }
        }
      },
      {
        $project: {
          mutualUsernames: mutual ? "$mutualUsernames" : [],
          incomingRequests: incoming ? "$incomingRequests" : []
        }
      },
      {
        $facet: {
          mutualProfiles: [
            { $unwind: "$mutualUsernames" },
            {
              $lookup: {
                from: "profiles",
                localField: "mutualUsernames",
                foreignField: "username",
                as: "profile"
              }
            },
            { $unwind: "$profile" },
            {
              $project: {
                username: "$profile.username",
                profilePicture: "$profile.profilePicture"
              }
            }
          ],
          incomingProfiles: [
            { $unwind: "$incomingRequests" },
            {
              $lookup: {
                from: "profiles",
                localField: "incomingRequests",
                foreignField: "username",
                as: "profile"
              }
            },
            { $unwind: "$profile" },
            {
              $project: {
                username: "$profile.username",
                profilePicture: "$profile.profilePicture"
              }
            }
          ]
        }
      }
    ]);

    const result = results[0] || {};
    res.status(200).json({
      mutual: mutual ? result.mutualProfiles : [],
      incoming: incoming ? result.incomingProfiles : [],
      message: "Friends fetched."
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Add friend
router.put(
  "/:username/add",
  requireNotGameBanned,
  targetGuards,
  async (req, res) => {
    const { username } = req.params;
    const { friendUsername } = req.body;

    if (req.user.username !== username)
      return res.status(403).json({ message: "Request Unauthorised." });

    if (username === friendUsername) {
      return res
        .status(400)
        .json({ message: "You cannot add yourself as a friend." });
    }

    try {
      if (!(await Profile.exists({ username: { $eq: friendUsername } }))) {
        return res.status(404).json({ message: "User not found." });
      }
      await Friend.collection.insertOne({ from: username, to: friendUsername });

      const mutual = await Friend.exists({
        from: { $eq: friendUsername },
        to: { $eq: username }
      });

      return res.status(200).json({
        message: mutual
          ? "You are now friends!"
          : "Friend request sent. Waiting for the other user to add you back."
      });
    } catch (error) {
      if (isDuplicateKey(error)) {
        return res
          .status(409)
          .json({ message: "Friend request already sent." });
      }

      console.error(error);
      return res.status(500).json({ message: "Server error" });
    }
  }
);

// Remove friend
router.put("/:username/remove", targetGuards, async (req, res) => {
  const { username } = req.params;
  const { friendUsername } = req.body;

  if (req.user.username !== username)
    return res.status(403).json({ message: "Request Unauthorised." });

  try {
    const result = await Friend.deleteMany({
      $or: [
        { from: username, to: { $eq: friendUsername } },
        { from: { $eq: friendUsername }, to: username }
      ]
    });

    if (result.deletedCount === 0) {
      return res
        .status(404)
        .json({ message: `You are not friends with ${friendUsername}.` });
    }

    res.json({ message: "Friend removed successfully." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
});

export default router;
