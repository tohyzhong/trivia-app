import express from "express";
import * as crypto from "node:crypto";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { getSocketIO } from "../socket.js";
import { PLAYABLE, draw } from "../game/questionBank.js";
import User from "../models/User.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import { listedCategories } from "../utils/categories.js";
import { schemas, validate } from "../utils/validate.js";
import { answerCutoff, usePowerup } from "../game/powerups.js";
import { ownSelection, publicGameState } from "../game/publicState.js";
import { arm, emitState, tryTick } from "../game/clock.js";
import { tryFinishEarly } from "../game/earlyFinish.js";
import { joinLobbyRoom, memberOf } from "../game/membership.js";
import {
  MAX_PLAYERS,
  PHASE,
  isDuplicateKey,
  newPlayerState,
  openedRound,
  transitionLobby,
  writeLobby
} from "../game/transition.js";
import { requireVerified } from "./authMiddleware.js";
import { listPublicLobbies } from "../game/publicLobbies.js";
import { NOT_SOLO, formatOf, modeOf } from "../game/rules.js";
import { addRoundRoutes } from "./round.js";
import { boundedChatPipeline, boundedChatPush } from "../game/chat.js";

const router = express.Router();
addRoundRoutes(router);

const approvedCategories = async () => [
  ...(await ClassicQuestion.distinct("category", PLAYABLE)),
  "Community"
];

const createGuards = [
  requireVerified,
  validate({ body: schemas.classicLobbyCreate })
];
const kickGuards = [validate({ body: schemas.kick })];
const publicListGuards = [validate({ query: schemas.publicLobbies })];
const approveGuards = [validate({ body: schemas.approve })];
const STARTED_MESSAGE = "The game has already started.";
// The phase and players of a lobby the host runs, to say why a change to it was refused.
const hostedLobby = (lobbyId, host) =>
  Lobby.findOne({ lobbyId, host }, { players: 1, "gameState.phase": 1 }).lean();
const sessionPlayerGuards = [validate({ body: schemas.sessionPlayer })];
const powerupGuards = [validate({ body: schemas.powerup })];
const chatGuards = [validate({ body: schemas.chat })];

// Create a new Solo lobby
router.post("/create", createGuards, async (req, res) => {
  try {
    const gameType = req.body.gameType;
    const username = req.user.username;
    const lobbyId = crypto.randomUUID();

    const [playerDoc] = await Profile.aggregate([
      { $match: { username } },
      {
        $lookup: {
          from: "lobbies",
          pipeline: [
            {
              $facet: {
                lobbyExists: [{ $match: { lobbyId } }, { $limit: 1 }],
                playerExists: [
                  {
                    $match: {
                      $expr: {
                        $ne: [{ $type: `$players.${username}` }, "missing"]
                      }
                    }
                  },
                  { $limit: 1 }
                ]
              }
            }
          ],
          as: "lobbyStatus"
        }
      },
      {
        $lookup: {
          from: "classicquestions",
          pipeline: [
            { $match: PLAYABLE },
            { $group: { _id: "$category" } },
            { $project: { _id: 0, category: "$_id" } }
          ],
          as: "categories"
        }
      },
      {
        $lookup: {
          from: "users",
          pipeline: [
            { $match: { username: username } },
            { $project: { gameBan: 1, _id: 0 } }
          ],
          as: "banInfo"
        }
      },
      {
        $addFields: {
          gameBan: { $arrayElemAt: ["$banInfo.gameBan", 0] }
        }
      },
      { $unwind: "$lobbyStatus" },
      {
        $addFields: {
          lobbyExists: {
            $gt: [{ $size: "$lobbyStatus.lobbyExists" }, 0]
          },
          playerExists: {
            $gt: [{ $size: "$lobbyStatus.playerExists" }, 0]
          }
        }
      },
      {
        $project: {
          username: 1,
          lobbyExists: 1,
          playerExists: 1,
          categories: "$categories.category",
          profilePicture: 1,
          currency: 1,
          powerups: 1,
          gameBan: 1
        }
      }
    ]);

    if (!playerDoc)
      return res.status(404).json({ message: "Player not found." });
    if (playerDoc.lobbyExists)
      return res.status(400).json({ message: "Lobby ID already exists." });
    if (playerDoc.playerExists)
      return res.status(409).json({ message: "Player already in a lobby." });
    if (playerDoc.categories.length === 0) {
      return res.status(400).json({ message: "No categories found." });
    }
    if (playerDoc.gameBan) {
      return res.status(400).json({ message: "Player is banned." });
    }

    const defaultCategory = playerDoc.categories.includes("General")
      ? "General"
      : playerDoc.categories[0];

    const lobby = {
      lobbyId,
      status: "waiting",
      host: username,
      players: {
        [username]: {
          ready: false,
          profilePicture: playerDoc.profilePicture
        }
      },
      gameType,
      gameSettings: {
        numQuestions: 10,
        timePerQuestion: 30,
        difficulty: 3, // 1-5 scale
        categories: [defaultCategory],
        publicVisible: true,
        name: `${username}'s Lobby`
      },
      gameState: {
        phase: PHASE.LOBBY,
        round: 0,
        v: 0,
        currentQuestion: 0,
        question: null,
        playerStates: { [username]: newPlayerState() },
        answerRevealed: false,
        lastUpdate: new Date()
      },
      chatMessages: [
        {
          sender: "System",
          message: `${username} has created the lobby.`,
          timestamp: new Date()
        }
      ],
      lastActivity: new Date()
    };

    await Lobby.collection.insertOne(lobby);
    await joinLobbyRoom(getSocketIO(), username, lobbyId);
    return res.status(201).json({
      lobbyId,
      message: "Lobby created successfully",
      categories: playerDoc.categories,
      currency: playerDoc.currency,
      powerups: playerDoc.powerups,
      status: lobby.status ?? ""
    });
  } catch (error) {
    // A second create by the same host passes the checks above together with the first.
    if (isDuplicateKey(error)) {
      return res.status(409).json({ message: "Player already in a lobby." });
    }
    console.error(error);
    res.status(500).json({ message: "Error creating lobby" });
  }
});

router.get("/check", async (req, res) => {
  try {
    const username = req.user.username;

    const [lobby, categories, profile, user] = await Promise.all([
      // A player is a key of `players`, which the index on `players` serves.
      Lobby.collection.findOne(
        { [`players.${username}`]: { $exists: true } },
        { projection: { _id: 0, lobbyId: 1, status: 1 } }
      ),
      listedCategories(),
      Profile.findOne(
        { username },
        { _id: 0, currency: 1, powerups: 1 }
      ).lean(),
      User.findOne({ username }, { _id: 0, gameBan: 1, chatBan: 1 }).lean()
    ]);

    if (user.gameBan) return res.status(400).json({ message: "User banned." });

    return res.status(200).json({
      lobbyId: lobby?.lobbyId ?? null,
      categories,
      currency: profile?.currency ?? 0,
      powerups: profile?.powerups ?? {},
      status: lobby?.status ?? "",
      chatBan: user.chatBan
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error checking lobby status." });
  }
});

// Connect a player to a Solo lobby (DIFFERENT FROM JOINING A LOBBY)
router.post("/connect/:lobbyId", async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const username = req.user.username;

    // A player who comes back finds a round that is due already closed.
    await tryTick(lobbyId);

    const newChatMessage = {
      sender: "System",
      message: `${username} has connected.`,
      timestamp: new Date()
    };

    const updatedLobby = await Lobby.collection.findOneAndUpdate(
      {
        lobbyId,
        [`players.${username}`]: { $exists: true }
      },
      {
        $push: { chatMessages: boundedChatPush(newChatMessage) },
        $set: { lastActivity: new Date() }
      },
      { returnDocument: "after" }
    );

    if (!updatedLobby) {
      return res.status(403).json({
        message: "Lobby not found or player not in lobby."
      });
    }

    const socketIO = getSocketIO();
    // A tab opened after the player's other tabs joined the room is in it too; a banned player's are not.
    if (!req.user.gameBan) await joinLobbyRoom(socketIO, username, lobbyId);
    socketIO.to(lobbyId).emit("updateChat", {
      chatMessages: updatedLobby.chatMessages
    });
    socketIO.to(lobbyId).emit("updateUsers", {
      players: updatedLobby.players,
      host: updatedLobby.host
    });
    emitState(lobbyId, updatedLobby);

    return res.status(200).json({
      message: "Player connected successfully",
      lobbyDetails: {
        ...updatedLobby,
        // The caller's own pick rides with the state it belongs to; nobody else's pick is sent.
        gameState: {
          ...publicGameState(updatedLobby),
          ownSelection: ownSelection(updatedLobby, username)
        }
      },
      serverNow: new Date()
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error retrieving lobby" });
  }
});

// Disconnect a player from a Solo lobby (DIFFERENT FROM LEAVING A LOBBY)
router.post("/disconnect/:lobbyId", sessionPlayerGuards, async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const { username } = req.user;

    const newChatMessage = {
      sender: "System",
      message: `${username} has disconnected.`,
      timestamp: new Date()
    };

    const updatedLobby = await Lobby.collection.findOneAndUpdate(
      { lobbyId, [`players.${username}`]: { $exists: true } },
      {
        $push: { chatMessages: boundedChatPush(newChatMessage) },
        $set: { lastActivity: new Date() }
      },
      { returnDocument: "after" }
    );

    if (!updatedLobby) {
      return res.status(404).json({ message: "Lobby not found." });
    }

    const socketIO = getSocketIO();
    socketIO
      .to(lobbyId)
      .emit("updateChat", { chatMessages: updatedLobby.chatMessages });

    return res
      .status(200)
      .json({ message: "Player disconnected successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error disconnecting from lobby" });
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
          "profile.profilePicture": 1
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
            profilePicture: userData.profile.profilePicture || ""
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

    const io = getSocketIO();
    io.to(lobbyId).emit("updateJoinRequests", lobby.joinRequests);

    return res.status(200).json({ message: "Join request sent." });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Error processing join request." });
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

    const chatMsg = {
      sender: "System",
      message: `${hostUsername} has approved the join request of ${usernameToApprove}.`,
      timestamp: new Date()
    };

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
              profilePicture: `$joinRequests.${usernameToApprove}.profilePicture`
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
    io.to(lobbyId).emit("updateUsers", {
      players: updatedLobby.players,
      host: updatedLobby.host
    });
    io.to(lobbyId).emit("updateJoinRequests", updatedLobby.joinRequests);
    io.to(lobbyId).emit("updateChat", {
      chatMessages: updatedLobby.chatMessages
    });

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

    const chatMsg = {
      sender: "System",
      message: `${hostUsername} has ${isRejection ? "rejected" : "kicked"} ${usernameToKick} from the lobby.`,
      timestamp: new Date()
    };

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
      {
        $unset: {
          [`players.${usernameToKick}`]: "",
          [`joinRequests.${usernameToKick}`]: "",
          [`gameState.playerStates.${usernameToKick}`]: ""
        },
        $push: { chatMessages: boundedChatPush(chatMsg) },
        $set: { lastActivity: new Date() }
      }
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
    io.to(lobbyId).emit("updateKick", usernameToKick);
    // From here on the kicked player's sockets receive nothing of this lobby.
    io.in(userRoom).socketsLeave(lobbyId);
    io.to(lobbyId).emit("updateUsers", {
      players: updatedLobby.players,
      host: updatedLobby.host
    });
    io.to(lobbyId).emit("updateJoinRequests", updatedLobby.joinRequests);
    io.to(lobbyId).emit("updateChat", {
      chatMessages: updatedLobby.chatMessages
    });

    return res.status(200).json({ message: "User kicked." });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Error kicking user." });
  }
});

const playerCount = { $size: { $objectToArray: "$players" } };

// Removes `username` from the lobby and returns the lobby after, or "deleted" when they were the
// last player and the lobby went with them in one delete. During a match the player's results
// stay and the player is marked absent; in a waiting lobby the player's state goes too. A
// concurrent leave moves the count between the two writes, so the pair is tried twice.
async function removePlayer(lobbyId, username) {
  const message = {
    sender: "System",
    message: `${username} has left.`,
    timestamp: new Date()
  };
  const stateKey = `gameState.playerStates.${username}`;
  const others = {
    $filter: {
      input: { $objectToArray: "$players" },
      as: "item",
      cond: { $ne: ["$$item.k", username] }
    }
  };
  const leave = [
    {
      $set: {
        [`players.${username}`]: "$$REMOVE",
        [stateKey]: {
          $cond: [
            { $eq: ["$gameState.phase", PHASE.LOBBY] },
            "$$REMOVE",
            { $mergeObjects: [`$${stateKey}`, { absent: true }] }
          ]
        },
        chatMessages: boundedChatPipeline(message),
        // Randomly assign another host if the host is leaving
        host: {
          $cond: [
            { $eq: ["$host", username] },
            {
              $arrayElemAt: [
                { $map: { input: others, as: "item", in: "$$item.k" } },
                { $floor: { $multiply: [{ $rand: {} }, { $size: others }] } }
              ]
            },
            "$host"
          ]
        },
        lastActivity: new Date()
      }
    }
  ];

  for (let attempt = 0; attempt < 2; attempt++) {
    const last = await Lobby.findOneAndDelete({
      lobbyId,
      ...memberOf(username),
      $expr: { $eq: [playerCount, 1] }
    });
    if (last) return "deleted";
    const left = await writeLobby(
      { lobbyId, ...memberOf(username), $expr: { $gt: [playerCount, 1] } },
      leave
    );
    if (left) return left;
  }
  return null;
}

router.post("/leave/:lobbyId", sessionPlayerGuards, async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const { username } = req.user;

    const lobby = await removePlayer(lobbyId, username);
    if (!lobby) {
      return res
        .status(404)
        .json({ message: "Lobby not found or player not in lobby." });
    }

    const socketIO = getSocketIO();
    socketIO.in(`user:${username}`).socketsLeave(lobbyId);
    if (lobby !== "deleted") {
      socketIO
        .to(lobbyId)
        .emit("updateChat", { chatMessages: lobby.chatMessages });
      socketIO.to(lobbyId).emit("updateUsers", {
        players: lobby.players,
        host: lobby.host
      });
      emitState(lobbyId, lobby);
      // The player who left may have been the only one the others were waiting for.
      await tryFinishEarly(lobby);
    }

    return res.status(200).json({ message: "Successfully left lobby." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error leaving lobby" });
  }
});

router.post("/chat/:lobbyId", chatGuards, async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const { message } = req.body;
    const username = req.user.username;

    if (req.user.chatBan)
      return res.status(403).json({
        message: "User is chat banned."
      });

    const newChatMessage = {
      sender: username,
      message,
      timestamp: new Date()
    };

    // Chat is not lobby activity: a chatty idle lobby must still expire.
    const { matchedCount } = await Lobby.collection.updateOne(
      {
        lobbyId,
        [`players.${username}`]: { $exists: true }
      },
      {
        $push: {
          chatMessages: boundedChatPush(newChatMessage)
        }
      }
    );

    if (!matchedCount) {
      return res.status(404).json({
        message: "Lobby not found or user not authorised to send messages."
      });
    }
    // Notify all players in the lobby
    const socketIO = getSocketIO();
    socketIO.to(lobbyId).emit("updateChat", { chatMessage: newChatMessage });

    return res.status(200).json({ message: "Chat message sent successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error sending chat message" });
  }
});

router.post("/ready/:lobbyId", async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const { username } = req.user;

    // The reply carries the lobby as this toggle left it, never a read from before it.
    const updateResult = await writeLobby(
      { lobbyId, [`players.${username}`]: { $exists: true } },
      [
        {
          $set: {
            [`players.${username}.ready`]: {
              $not: [`$players.${username}.ready`]
            },
            lastActivity: new Date()
          }
        }
      ]
    );

    if (!updateResult) {
      return res
        .status(404)
        .json({ message: "Lobby not found or player already in lobby." });
    }

    const socketIO = getSocketIO();
    socketIO.to(lobbyId).emit("updateUsers", {
      players: updateResult.players,
      host: updateResult.host
    });

    res.status(200).json({ message: "Ready status updated" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error updating ready status" });
  }
});

async function knownCategories(req, res, next) {
  try {
    const allowedCategories = await approvedCategories();
    const { categories } = req.body.gameSettings;
    if (!categories.every((category) => allowedCategories.includes(category))) {
      return res.status(400).json({ message: "Unknown category selected." });
    }
    next();
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error updating game settings" });
  }
}

/** Saves already validated settings for the host of a waiting lobby; the knowledge routes share it. */
export async function saveSettings(req, res) {
  try {
    const { lobbyId } = req.params;
    const { gameSettings } = req.body;
    const { username } = req.user;

    const newChatMessage = {
      sender: "System",
      message: `${username} has updated the game settings.`,
      timestamp: new Date()
    };

    // One $set per field, so a settings update can never replace the whole object.
    const fields = Object.fromEntries(
      Object.entries(gameSettings).map(([key, value]) => [
        `gameSettings.${key}`,
        value
      ])
    );

    const updatedLobby = await writeLobby(
      {
        lobbyId,
        [`players.${username}`]: { $exists: true },
        host: username,
        "gameState.phase": PHASE.LOBBY
      },
      {
        $set: { ...fields, lastActivity: new Date() },
        $push: {
          chatMessages: boundedChatPush(newChatMessage)
        }
      }
    );

    if (!updatedLobby) {
      if (await Lobby.exists({ lobbyId, host: username })) {
        return res.status(409).json({
          message: "Settings cannot be changed after the game has started."
        });
      }
      return res
        .status(404)
        .json({ message: "Lobby not found or access denied." });
    }

    const socketIO = getSocketIO();
    socketIO.to(lobbyId).emit("updateChat", {
      chatMessages: updatedLobby.chatMessages
    });
    socketIO.to(lobbyId).emit("updateSettings", {
      gameSettings: updatedLobby.gameSettings
    });

    return res
      .status(200)
      .json({ message: "Game settings updated successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error updating game settings" });
  }
}

const settingsGuards = [
  validate({ body: schemas.classicSettings }),
  knownCategories
];
router.post("/updateSettings/:lobbyId", settingsGuards, saveSettings);

router.post("/startlobby/:lobbyId", async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const loggedInUser = req.user.username;

    const [lobbyResult] = await Lobby.collection
      .aggregate([
        { $match: { lobbyId, [`players.${loggedInUser}`]: { $exists: true } } },
        {
          $lookup: {
            from: "users",
            let: { playerUsernames: { $objectToArray: "$players" } },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      {
                        $in: [
                          "$username",
                          {
                            $map: {
                              input: "$$playerUsernames",
                              as: "p",
                              in: "$$p.k"
                            }
                          }
                        ]
                      },
                      { $eq: ["$gameBan", true] }
                    ]
                  }
                }
              },
              { $project: { username: 1 } }
            ],
            as: "bannedPlayers"
          }
        }
      ])
      .toArray();

    if (!lobbyResult) {
      return res.status(404).json({ message: "Lobby not found" });
    }

    const lobby = lobbyResult;
    const banned = lobby.bannedPlayers;

    if (lobby.gameState.phase !== PHASE.LOBBY) {
      return res.status(409).json({ message: "Lobby has already started." });
    }

    if (lobby.host !== loggedInUser) {
      return res.status(403).json({ message: "Only host can start the game." });
    }

    if (banned.length > 0) {
      return res.status(403).json({
        message: "One or more players are banned from playing.",
        bannedPlayers: banned.map((u) => u.username)
      });
    }

    const players = Object.keys(lobby.players);
    const readyCount = players.filter((u) => lobby.players[u].ready).length;

    if (readyCount / players.length < 0.5)
      return res
        .status(403)
        .json({ message: "At least 50% must be ready to start." });

    if (modeOf(lobby.gameType) !== "solo" && players.length <= 1)
      return res.status(403).json({
        message: "You can't start a multiplayer game with only 1 player."
      });

    // Configure game state
    const { questionIds, questionCategories, question } = await draw({
      type: formatOf(lobby.gameType),
      count: lobby.gameSettings.numQuestions,
      difficulty: lobby.gameSettings.difficulty,
      categories: lobby.gameSettings.categories,
      community: lobby.gameSettings.community
    });

    if (questionIds.length < lobby.gameSettings.numQuestions)
      return res.status(500).json({
        message: `Error starting lobby. There ${questionIds.length === 0 ? "are no questions available." : questionIds.length === 1 ? "is only 1 question available." : "are only " + questionIds.length + " questions available."} `
      });

    const now = new Date();
    const fields = {
      questionIds,
      question,
      questionCategories,
      answers: {},
      locked: {},
      // Settlement pays this roster and keys the payout by the start, whoever is in the lobby at the end.
      startedAt: now,
      roster: players
    };

    // The questions were drawn for these settings and this roster of a waiting lobby; anything else
    // changed it since. The players are compared by count and membership, because a stored
    // document only equals another with its fields in the same order.
    const started = await transitionLobby(
      lobbyId,
      {
        phase: PHASE.LOBBY,
        round: 0,
        gameSettings: lobby.gameSettings,
        $expr: {
          $eq: [{ $size: { $objectToArray: "$players" } }, players.length]
        },
        ...Object.fromEntries(
          players.map((u) => [`players.${u}`, { $exists: true }])
        )
      },
      { phase: PHASE.OPEN, round: 1 },
      {
        $set: {
          ...Object.fromEntries(
            Object.entries(fields).map(([key, value]) => [
              `gameState.${key}`,
              value
            ])
          ),
          ...openedRound(now, lobby.gameSettings.timePerQuestion),
          lastActivity: now
        }
      }
    );

    if (!started) {
      return res.status(409).json({
        message: "The lobby changed while it was starting. Try again."
      });
    }
    arm(started);

    // Notify players in the lobby
    getSocketIO().to(lobbyId).emit("updateStatus", { status: "in-progress" });
    emitState(lobbyId, started);

    return res.status(200).json({ message: "Lobby started." });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error starting lobby." });
  }
});

/**
 * Stores a player's answer for the open round in one conditional update and returns the updated
 * lobby, or null when the lobby cannot take it. Sending the stored option again changes nothing,
 * so the first time of an answer is kept.
 */
function recordAnswer({ lobbyId, username, round, option }, at) {
  const filter = {
    lobbyId,
    "gameState.phase": PHASE.OPEN,
    // The format is the part of "<mode>-<format>" after the dash.
    gameType: typeof option === "number" ? /-classic$/ : /-knowledge$/,
    [`players.${username}`]: { $exists: true },
    [`gameState.answers.${username}.option`]: { $ne: option },
    // An answer after the player's own cutoff (the deadline, the grace and that player's Add Time) is late.
    $expr: { $gt: [answerCutoff(username), at] },
    // A locked answer stays until its player unlocks it.
    [`gameState.locked.${username}`]: { $ne: true }
  };
  // Clients older than the round number answer for the round that is open.
  if (round !== undefined) filter["gameState.round"] = round;

  return writeLobby(filter, {
    $set: {
      [`gameState.answers.${username}`]: { option, at },
      lastActivity: at
    }
  });
}

// The 409 for a different option sent to a closed round, after time is up or to a locked answer;
// a late one also closes a round whose timer was lost.
async function refuseChange(lobby, lobbyId, locked) {
  const { phase, closeAt } = lobby.gameState;
  if (locked && phase === PHASE.OPEN && new Date(closeAt) > new Date()) {
    return "Unlock your answer to change it.";
  }
  if (phase === PHASE.OPEN) await tryTick(lobbyId);
  return phase === PHASE.CLOSED ? "The round is over." : "Time is up.";
}

/** Answers why recordAnswer stored nothing; the same option as the stored one is not a failure. */
async function rejectAnswer(res, { lobbyId, username, round, option }) {
  const lobby = await Lobby.collection.findOne(
    { lobbyId, [`players.${username}`]: { $exists: true } },
    {
      projection: {
        gameType: 1,
        "gameState.phase": 1,
        "gameState.round": 1,
        "gameState.closeAt": 1,
        [`gameState.answers.${username}`]: 1,
        [`gameState.locked.${username}`]: 1,
        // The write counter orders this reply against the confirmations the client already has.
        "gameState.v": 1
      }
    }
  );
  if (!lobby) {
    return res.status(404).json({ message: "Lobby or player not found." });
  }
  if (
    (formatOf(lobby.gameType) === "classic") !==
    (typeof option === "number")
  ) {
    return res.status(400).json({ message: "Invalid answer." });
  }
  if (lobby.gameState.phase === PHASE.LOBBY) {
    return res.status(409).json({ message: "The game has not started." });
  }
  if (round !== undefined && round !== lobby.gameState.round) {
    return res.status(409).json({ message: "That round is over." });
  }
  const own = ownSelection(lobby, username);
  if (own.option === option) {
    return res
      .status(200)
      .json({ message: "Answer already recorded.", ownSelection: own });
  }
  const message = await refuseChange(lobby, lobbyId, own.locked);
  return res.status(409).json({ message });
}

const submitGuards = [validate({ body: schemas.submit })];

router.post("/submit/:lobbyId", submitGuards, async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const { round, option } = req.body;
    const username = req.user.username;
    const timeNow = new Date();

    const lobby = await recordAnswer(
      { lobbyId, username, round, option },
      timeNow
    );
    if (!lobby) {
      return await rejectAnswer(res, { lobbyId, username, round, option });
    }

    const own = ownSelection(lobby, username);
    getSocketIO().to(`user:${username}`).emit("ownSelection", own);
    // The round closes when every player present has locked in, or at its close time.
    emitState(lobbyId, lobby);
    return res.status(200).json({
      message: "Option submitted. Waiting for others.",
      ownSelection: own
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error starting lobby." });
  }
});

// Tells the lobby's players that a power-up was used: a chat line, and the clock for Add Time.
async function announcePowerup(lobbyId, username, powerupName) {
  const timeNow = new Date();
  const updatedLobby = await writeLobby(
    { lobbyId },
    {
      $set: { lastActivity: timeNow },
      $push: {
        chatMessages: boundedChatPush({
          sender: "System",
          message: `${username} used ${powerupName}.`,
          timestamp: timeNow
        })
      }
    }
  );
  if (!updatedLobby) return;
  if (powerupName === "Add Time") {
    emitState(lobbyId, updatedLobby);
  }
  getSocketIO()
    .to(lobbyId)
    .emit("updateChat", { chatMessages: updatedLobby.chatMessages });
}

router.post("/use-powerup/:lobbyId", powerupGuards, async (req, res) => {
  const { lobbyId } = req.params;
  try {
    const { powerupName } = req.body;
    const username = req.user.username;

    const lobby = await Lobby.findOne({ lobbyId }).lean();

    if (!lobby) {
      return res.status(404).json({ message: "Lobby not found." });
    }

    if (lobby.gameState.phase === PHASE.LOBBY) {
      return res.status(409).json({ message: "The lobby is not in a match." });
    }

    if (!Object.hasOwn(lobby.players, username)) {
      return res.status(400).json({ message: "Player not in game." });
    }

    if (lobby.gameState.phase !== PHASE.OPEN) {
      return res.status(400).json({
        message: "You cannot use powerups after the round has ended."
      });
    }

    const used = await usePowerup(lobby, username, powerupName);
    if (used.status !== 200) {
      return res.status(used.status).json(used.body);
    }

    // The players hear of it only now that the power-up is paid for and applied; failing to tell
    // them does not undo it, so the player still gets the answer (the hint is only in it).
    await announcePowerup(lobbyId, username, powerupName).catch((error) =>
      console.error("Could not announce a power-up", error)
    );

    res.json(used.body);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error using powerup." });
  }
});

export default router;
