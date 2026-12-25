import Lobby from "../../models/Lobby.js";
import Profile from "../../models/Profile.js";
import { getSocketIO } from "../../socket.js";
import User from "../../models/User.js";
import { listedCategories } from "../../utils/categories.js";
import { jevEnabled } from "../../utils/jev.js";
import { schemas, validate } from "../../utils/validate.js";
import { emitState } from "../../game/clock.js";
import { leaveLobby } from "../../game/leave.js";
import { joinLobbyRoom } from "../../game/membership.js";
import { badgeOf } from "../../game/playerBadge.js";
import {
  MAX_PLAYERS,
  PHASE,
  markLeftResults,
  newPlayerState,
  writeLobby
} from "../../game/transition.js";
import { requireVerifiedOrGuest } from "../authMiddleware.js";
import { listPublicLobbies } from "../../game/publicLobbies.js";
import { NOT_SOLO } from "../../game/rules.js";
import { STARTED_MESSAGE, createLobby } from "./shared.js";
import { balanceOf } from "../../game/wallet.js";
import {
  emitChat,
  emitJoinRequests,
  emitOut,
  emitUsers
} from "../../game/roomEmits.js";
import { boundedChatPipeline, systemLine } from "../../game/chat.js";

import router, { knowledgeRouter } from "./router.js";
const createGuards = [
  requireVerifiedOrGuest,
  validate({ body: schemas.classicLobbyCreate })
];
const knowledgeCreateGuards = [
  requireVerifiedOrGuest,
  validate({ body: schemas.knowledgeLobbyCreate })
];
const kickGuards = [validate({ body: schemas.kick })];
const publicListGuards = [validate({ query: schemas.publicLobbies })];
const approveGuards = [validate({ body: schemas.approve })];
// The phase and players of a lobby the host runs, to say why a change to it was refused.
const hostedLobby = (lobbyId, host) =>
  Lobby.findOne({ lobbyId, host }, { players: 1, "gameState.phase": 1 }).lean();
const sessionPlayerGuards = [validate({ body: schemas.sessionPlayer })];
const NEW_LOBBY_SETTINGS = {
  numQuestions: 10,
  timePerQuestion: 30,
  difficulty: 3, // 1-5 scale
  publicVisible: true,
  ruleset: "points"
};
// Create a new lobby
router.post("/create", createGuards, (req, res) =>
  createLobby(req, res, NEW_LOBBY_SETTINGS, listedCategories)
);
knowledgeRouter.post("/create", knowledgeCreateGuards, (req, res) =>
  createLobby(req, res, {
    ...NEW_LOBBY_SETTINGS,
    community: false // Either community questions or entire generated question bank
  })
);
// An account without a profile has nothing to spend yet.
const walletOf = (profile) => ({
  currency: balanceOf(profile ?? {}),
  powerups: profile?.powerups ?? {}
});
router.get("/check", async (req, res) => {
  try {
    const username = req.user.username;

    const [lobby, categories, profile] = await Promise.all([
      // A player is a key of `players`, which the index on `players` serves.
      Lobby.collection.findOne(
        { [`players.${username}`]: { $exists: true } },
        { projection: { _id: 0, lobbyId: 1, status: 1 } }
      ),
      listedCategories(),
      Profile.findOne(
        { username },
        { _id: 0, coins: 1, currency: 1, powerups: 1 }
      ).lean()
    ]);

    if (req.user.gameBan)
      return res.status(400).json({ message: "User banned." });

    return res.status(200).json({
      lobbyId: lobby?.lobbyId ?? null,
      categories,
      ...walletOf(profile),
      twentyqAvailable: jevEnabled(),
      status: lobby?.status ?? "",
      chatBan: req.user.chatBan
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error checking lobby status." });
  }
});
router.get("/public", publicListGuards, async (req, res) => {
  try {
    res.status(200).json({ lobbies: await listPublicLobbies(req.query) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Error fetching lobbies." });
  }
});
router.post("/requestjoin/:lobbyId", async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const username = req.user.username;

    const [userData] = await User.aggregate([
      {
        $match: {
          username,
          gameBan: false
        }
      },
      {
        $lookup: {
          from: "profiles",
          localField: "username",
          foreignField: "username",
          as: "profile"
        }
      },
      {
        $unwind: "$profile"
      },
      {
        $project: {
          "profile.profilePicture": 1,
          "profile.progress": 1,
          "profile.cosmetics.equipped": 1
        }
      }
    ]);

    if (!userData) {
      return res.status(404).json({ message: "Player not found or banned." });
    }

    // Only a lobby that has not started takes a request, and a member never asks to join.
    const lobby = await writeLobby(
      {
        lobbyId,
        gameType: NOT_SOLO,
        "gameState.phase": PHASE.LOBBY,
        [`players.${username}`]: { $exists: false }
      },
      {
        $set: {
          [`joinRequests.${username}`]: {
            profilePicture: userData.profile.profilePicture || "",
            ...badgeOf(userData.profile)
          }
        }
      }
    );

    if (!lobby) {
      const current = await Lobby.findOne(
        { lobbyId, gameType: NOT_SOLO },
        { [`players.${username}`]: 1, "gameState.phase": 1 }
      ).lean();
      if (!current) {
        return res.status(404).json({ message: "No valid lobby found." });
      }
      if (current.players?.[username]) {
        return res.status(200).json({ message: "Already in lobby." });
      }
      return res.status(409).json({ message: STARTED_MESSAGE });
    }

    emitJoinRequests(lobbyId, lobby.joinRequests);

    return res.status(200).json({ message: "Join request sent." });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Error processing join request." });
  }
});
// A player takes back their own pending request. The name comes from the session only, so nobody
// can withdraw another player's.
router.post("/withdraw/:lobbyId", async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const request = `joinRequests.${req.user.username}`;
    // Not writeLobby: a request is no part of the match, so removing it must not move the write
    // counter that a round close is conditional on.
    const lobby = await Lobby.collection.findOneAndUpdate(
      { lobbyId, [request]: { $exists: true } },
      { $unset: { [request]: "" } },
      { returnDocument: "after" }
    );

    // With nothing pending there is nothing to do, unless there is no such lobby either.
    if (lobby) emitJoinRequests(lobbyId, lobby.joinRequests);
    else if (!(await Lobby.exists({ lobbyId }))) {
      return res.status(404).json({ message: "Lobby not found." });
    }

    return res.status(200).json({ message: "Join request withdrawn." });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Error withdrawing join request." });
  }
});
// Says why the guarded approval wrote nothing: the match started, the lobby is full, or the host is not the host.
async function refuseApproval(res, lobbyId, hostUsername) {
  const current = await hostedLobby(lobbyId, hostUsername);
  if (current && current.gameState.phase !== PHASE.LOBBY) {
    return res.status(409).json({ message: STARTED_MESSAGE });
  }
  if (current && Object.keys(current.players).length >= MAX_PLAYERS) {
    return res.status(409).json({ message: "The lobby is full." });
  }
  return res.status(403).json({ message: "Unauthorized or invalid request." });
}
router.post("/approve/:lobbyId", approveGuards, async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const { usernameToApprove } = req.body;
    const hostUsername = req.user.username;

    if (!(await Lobby.exists({ lobbyId, host: hostUsername }))) {
      return res
        .status(403)
        .json({ message: "Unauthorized or invalid request." });
    }

    // Check if the user is already in another lobby
    const existingLobby = await Lobby.findOne({
      lobbyId: { $ne: lobbyId },
      [`players.${usernameToApprove}`]: { $exists: true }
    });

    if (existingLobby) {
      return res.status(400).json({
        message: `${usernameToApprove} is already in another lobby.`
      });
    }

    const chatMsg = systemLine(
      `${hostUsername} has approved the join request of ${usernameToApprove}.`
    );

    // Only a lobby that has not started takes a player, and it takes at most MAX_PLAYERS.
    const updatedLobby = await writeLobby(
      {
        lobbyId,
        host: hostUsername,
        "gameState.phase": PHASE.LOBBY,
        [`joinRequests.${usernameToApprove}`]: { $exists: true },
        $expr: {
          $lt: [{ $size: { $objectToArray: "$players" } }, MAX_PLAYERS]
        }
      },
      [
        {
          $set: {
            [`players.${usernameToApprove}`]: {
              ready: false,
              profilePicture: `$joinRequests.${usernameToApprove}.profilePicture`,
              level: `$joinRequests.${usernameToApprove}.level`,
              prestige: `$joinRequests.${usernameToApprove}.prestige`,
              equipped: `$joinRequests.${usernameToApprove}.equipped`
            },
            [`gameState.playerStates.${usernameToApprove}`]: newPlayerState(),
            lastActivity: new Date(),
            chatMessages: boundedChatPipeline(chatMsg)
          }
        },
        {
          $unset: [`joinRequests.${usernameToApprove}`]
        }
      ]
    );

    if (!updatedLobby) return refuseApproval(res, lobbyId, hostUsername);

    const io = getSocketIO();
    const userRoom = `user:${usernameToApprove}`;
    await joinLobbyRoom(io, usernameToApprove, lobbyId);
    io.to(userRoom).emit("approveUser", lobbyId);
    emitUsers(lobbyId, updatedLobby);
    emitJoinRequests(lobbyId, updatedLobby.joinRequests);
    emitChat(lobbyId, updatedLobby);

    return res.status(200).json({ message: "User approved." });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Error approving user." });
  }
});
router.post("/kick/:lobbyId", kickGuards, async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const { usernameToKick, isRejection } = req.body;
    const hostUsername = req.user.username;

    if (hostUsername === usernameToKick)
      return res
        .status(403)
        .json({ message: "You are not allowed to kick yourself." });

    const chatMsg = systemLine(
      `${hostUsername} has ${isRejection ? "rejected" : "kicked"} ${usernameToKick} from the lobby.`
    );

    // Try to remove from either players or joinRequests, while the lobby is waiting: a started
    // match keeps every player's results.
    const updatedLobby = await writeLobby(
      {
        lobbyId,
        host: hostUsername,
        "gameState.phase": PHASE.LOBBY,
        $or: [
          { [`players.${usernameToKick}`]: { $exists: true } },
          { [`joinRequests.${usernameToKick}`]: { $exists: true } }
        ]
      },
      [
        {
          $unset: [
            `players.${usernameToKick}`,
            `joinRequests.${usernameToKick}`,
            `connectAnnounced.${usernameToKick}`,
            `gameState.playerStates.${usernameToKick}`
          ]
        },
        {
          $set: {
            chatMessages: boundedChatPipeline(chatMsg),
            lastActivity: new Date()
          }
        },
        markLeftResults
      ]
    );

    if (!updatedLobby) {
      const current = await hostedLobby(lobbyId, hostUsername);
      if (current && current.gameState.phase !== PHASE.LOBBY) {
        return res.status(409).json({ message: STARTED_MESSAGE });
      }
      return res
        .status(403)
        .json({ message: "Unauthorized or user not found." });
    }

    const io = getSocketIO();
    const userRoom = `user:${usernameToKick}`;
    io.to(userRoom).emit(isRejection ? "rejectUser" : "kickUser", lobbyId);
    emitOut(usernameToKick, lobbyId);
    // From here on the kicked player's sockets receive nothing of this lobby.
    io.in(userRoom).socketsLeave(lobbyId);
    emitUsers(lobbyId, updatedLobby);
    emitJoinRequests(lobbyId, updatedLobby.joinRequests);
    emitChat(lobbyId, updatedLobby);
    // The last match now marks the player as gone, as it does when one leaves.
    emitState(lobbyId, updatedLobby);

    return res.status(200).json({ message: "User kicked." });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Error kicking user." });
  }
});
router.post("/leave/:lobbyId", sessionPlayerGuards, async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const { username } = req.user;

    if (!(await leaveLobby(lobbyId, username))) {
      return res
        .status(404)
        .json({ message: "Lobby not found or player not in lobby." });
    }

    return res.status(200).json({ message: "Successfully left lobby." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error leaving lobby" });
  }
});
