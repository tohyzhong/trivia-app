import express from "express";
import * as crypto from "node:crypto";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { getSocketIO, getUserSocketMap } from "../socket.js";
import { PLAYABLE, draw } from "../game/questionBank.js";
import User from "../models/User.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import { POWERUP_FIELDS, schemas, validate } from "../utils/validate.js";
import { answerCutoff } from "../game/powerups.js";
import { ownSelection, publicGameState } from "../game/publicState.js";
import { arm, emitState, tryTick } from "../game/clock.js";
import { joinLobbyRoom } from "../game/membership.js";
import {
  PHASE,
  isDuplicateKey,
  newPlayerState,
  openedRound,
  transitionLobby,
  writeLobby
} from "../game/transition.js";
import { requireVerified } from "./authMiddleware.js";
import { listPublicLobbies } from "../game/publicLobbies.js";
import { formatOf, modeOf } from "../game/rules.js";
import { addRoundRoutes } from "./round.js";

const router = express.Router();
addRoundRoutes(router);

// A question counts unless a moderator rejected it; questions without the field predate moderation.
// A player's power-ups before any is used.
const freshPowerups = () => ({
  "Hint Boost": [],
  "Add Time": false,
  "Double Points": false
});
const notRejected = { approved: { $ne: false } };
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
const sessionPlayerGuards = [validate({ body: schemas.sessionPlayer })];
const powerupGuards = [validate({ body: schemas.powerup })];
const MAX_CHAT_MESSAGES = 100;
// Every chatMessages write keeps only the newest MAX_CHAT_MESSAGES entries.
const boundedChatPush = (message) => ({
  $each: [message],
  $slice: -MAX_CHAT_MESSAGES
});
const boundedChatPipeline = (message) => ({
  $slice: [{ $concatArrays: ["$chatMessages", [message]] }, -MAX_CHAT_MESSAGES]
});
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

    const [result] = await Profile.collection
      .aggregate([
        { $match: { username } },

        {
          $facet: {
            lobby: [
              {
                $lookup: {
                  from: "lobbies",
                  pipeline: [
                    {
                      $match: {
                        $expr: {
                          $ne: [{ $type: `$players.${username}` }, "missing"]
                        }
                      }
                    },
                    { $project: { lobbyId: 1, status: 1 } }
                  ],
                  as: "lobby"
                }
              },
              { $unwind: { path: "$lobby", preserveNullAndEmptyArrays: true } },
              { $match: { lobby: { $ne: null } } },
              { $replaceRoot: { newRoot: "$lobby" } }
            ],
            categories: [
              {
                $lookup: {
                  from: "classicquestions",
                  pipeline: [
                    { $match: notRejected },
                    { $group: { _id: "$category" } },
                    { $project: { _id: 0, category: "$_id" } }
                  ],
                  as: "categories"
                }
              },
              {
                $unwind: {
                  path: "$categories",
                  preserveNullAndEmptyArrays: true
                }
              },
              { $match: { categories: { $ne: null } } },
              { $replaceRoot: { newRoot: "$categories" } }
            ],
            profile: [
              {
                $project: {
                  _id: 0,
                  currency: 1,
                  powerups: 1
                }
              }
            ],
            user: [
              {
                $lookup: {
                  from: "users",
                  pipeline: [
                    {
                      $match: {
                        username
                      }
                    },
                    { $project: { _id: 0, gameBan: 1, chatBan: 1 } }
                  ],
                  as: "user"
                }
              },
              { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
              { $match: { user: { $ne: null } } },
              { $replaceRoot: { newRoot: "$user" } }
            ]
          }
        }
      ])
      .toArray();

    const lobby = result.lobby[0] ?? null;
    const categories = result.categories?.map((c) => c.category) ?? [];
    const currency = result.profile[0]?.currency ?? 0;
    const powerups = result.profile[0]?.powerups ?? {};

    if (result.user[0].gameBan)
      return res.status(400).json({ message: "User banned." });

    return res.status(200).json({
      lobbyId: lobby?.lobbyId ?? null,
      categories,
      currency,
      powerups,
      status: lobby?.status ?? "",
      chatBan: result.user[0].chatBan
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
      serverTimeNow: new Date()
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

// A join write that matched nothing: a player already in the lobby, or a running match, is the
// cause worth naming.
async function refuseWrite(res, lobbyId, status, message, member) {
  if (member && (await Lobby.exists({ lobbyId, [member]: { $exists: true } })))
    return res.status(200).json({ message: "Already in lobby." });
  const running = await Lobby.exists({ lobbyId, status: { $ne: "waiting" } });
  return running
    ? res.status(409).json({ message: "The match has already started." })
    : res.status(status).json({ message });
}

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

    const member = `players.${username}`;
    const open = { lobbyId, status: "waiting", gameType: { $not: /solo/i } };
    const lobby = await Lobby.collection.findOneAndUpdate(
      { ...open, [member]: { $exists: false } },
      {
        $set: {
          [`joinRequests.${username}`]: {
            profilePicture: userData.profile.profilePicture || ""
          }
        }
      },
      {
        returnDocument: "after",
        projection: { joinRequests: 1 }
      }
    );

    if (!lobby) {
      return refuseWrite(res, lobbyId, 404, "No valid lobby found.", member);
    }

    const io = getSocketIO();
    io.to(lobbyId).emit("updateJoinRequests", lobby.joinRequests);

    return res.status(200).json({ message: "Join request sent." });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Error processing join request." });
  }
});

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

    const updatedLobby = await Lobby.collection.findOneAndUpdate(
      {
        lobbyId,
        host: hostUsername,
        status: "waiting",
        [`joinRequests.${usernameToApprove}`]: { $exists: true }
      },
      [
        {
          $set: {
            [`players.${usernameToApprove}`]: {
              ready: false,
              profilePicture: `$joinRequests.${usernameToApprove}.profilePicture`
            },
            [`gameState.playerStates.${usernameToApprove}`]: {
              score: 0,
              correctScore: 0,
              streakBonus: 0,
              selectedOption: {
                $cond: [
                  { $regexMatch: { input: "$gameType", regex: "classic" } },
                  0,
                  ""
                ]
              },
              submitted: false,
              answerHistory: {},
              powerups: freshPowerups()
            },
            lastActivity: new Date(),
            chatMessages: boundedChatPipeline(chatMsg)
          }
        },
        {
          $unset: [`joinRequests.${usernameToApprove}`]
        }
      ],
      { returnDocument: "after" }
    );

    if (!updatedLobby) {
      return refuseWrite(res, lobbyId, 403, "Unauthorized or invalid request.");
    }

    const io = getSocketIO();
    const userSocketMap = getUserSocketMap();
    const targetSocketIds = userSocketMap.get(usernameToApprove);
    if (targetSocketIds && Array.isArray(targetSocketIds)) {
      targetSocketIds.forEach((socketId) => {
        io.to(socketId).emit("approveUser", lobbyId);
      });
    }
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

    // Try to remove from either players or joinRequests
    const updatedLobby = await Lobby.collection.findOneAndUpdate(
      {
        lobbyId,
        host: hostUsername,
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
        $set: {
          lastActivity: new Date()
        }
      },
      { returnDocument: "after" }
    );

    if (!updatedLobby) {
      return res
        .status(403)
        .json({ message: "Unauthorized or user not found." });
    }

    const io = getSocketIO();
    const userSocketMap = getUserSocketMap();
    const targetSocketIds = userSocketMap.get(usernameToKick);
    if (targetSocketIds && Array.isArray(targetSocketIds)) {
      targetSocketIds.forEach((socketId) => {
        io.to(socketId).emit(isRejection ? "rejectUser" : "kickUser", lobbyId);
      });
    }
    io.to(lobbyId).emit("updateKick", usernameToKick);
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

router.post("/leave/:lobbyId", sessionPlayerGuards, async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const { username } = req.user;

    const newChatMessage = {
      sender: "System",
      message: `${username} has left.`,
      timestamp: new Date()
    };

    const lobby = await Lobby.collection.findOneAndUpdate(
      { lobbyId, [`players.${username}`]: { $exists: true } },
      [
        {
          $set: {
            [`players.${username}`]: "$$REMOVE",
            [`gameState.playerStates.${username}`]: "$$REMOVE",
            chatMessages: boundedChatPipeline(newChatMessage),
            // Randomly assign another host if the host is leaving
            host: {
              $cond: [
                { $eq: ["$host", username] },
                {
                  $let: {
                    vars: { remaining: { $objectToArray: "$players" } },
                    in: {
                      $cond: [
                        { $gt: [{ $size: "$$remaining" }, 1] },
                        {
                          $arrayElemAt: [
                            {
                              $map: {
                                input: {
                                  $filter: {
                                    input: "$$remaining",
                                    as: "item",
                                    cond: { $ne: ["$$item.k", username] }
                                  }
                                },
                                as: "item",
                                in: "$$item.k"
                              }
                            },
                            {
                              $floor: {
                                $multiply: [
                                  { $rand: {} },
                                  { $subtract: [{ $size: "$$remaining" }, 1] }
                                ]
                              }
                            }
                          ]
                        },
                        null
                      ]
                    }
                  }
                },
                "$host"
              ]
            },
            lastActivity: new Date()
          }
        }
      ],
      { returnDocument: "after" }
    );

    if (!lobby) {
      return res
        .status(404)
        .json({ message: "Lobby not found or player not in lobby." });
    }

    const socketIO = getSocketIO();
    socketIO
      .to(lobbyId)
      .emit("updateChat", { chatMessages: lobby.chatMessages });
    socketIO.to(lobbyId).emit("updateUsers", {
      players: lobby.players,
      host: lobby.host
    });
    emitState(lobbyId, lobby);

    // Delete lobby if it's empty
    if (!lobby.players || Object.keys(lobby.players).length === 0) {
      await Lobby.deleteOne({ lobbyId });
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

    const updateResult = await Lobby.collection.findOneAndUpdate(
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
      ],
      { returnDocument: "after" }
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

    const updatedLobby = await Lobby.collection.findOneAndUpdate(
      {
        lobbyId,
        [`players.${username}`]: { $exists: true },
        host: username,
        status: "waiting"
      },
      {
        $set: { ...fields, lastActivity: new Date() },
        $push: {
          chatMessages: boundedChatPush(newChatMessage)
        }
      },
      { returnDocument: "after" }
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

router.post("/use-powerup/:lobbyId", powerupGuards, async (req, res) => {
  const { lobbyId } = req.params;
  try {
    const { powerupName } = req.body;
    const username = req.user.username;

    const lobby = await Lobby.findOne({ lobbyId });

    if (!lobby) {
      return res.status(404).json({ message: "Lobby not found." });
    }

    if (lobby.status !== "in-progress") {
      return res.status(409).json({ message: "The lobby is not in a match." });
    }

    if (!Object.hasOwn(lobby.gameState.playerStates, username)) {
      return res.status(400).json({ message: "Player not in game." });
    }

    // Disable unnecessary usage of powerup
    if (powerupName === "Double Points") {
      const lobbyType = lobby.gameType.split("-")[0];
      const doubleUsed = Object.values(lobby.gameState.playerStates)
        .map((value) => value.powerups["Double Points"])
        .includes(true);

      if (lobbyType === "coop" && doubleUsed) {
        return res.status(400).json({
          message: "One of your teammates already used this powerup."
        });
      }
    }

    // Round ended
    if (lobby.gameState.answerRevealed) {
      return res.status(400).json({
        message: "You cannot use powerups after the round has ended."
      });
    }

    // Powerup already used
    const alreadyUsed =
      lobby.gameState.playerStates[username].powerups?.[powerupName];
    if (
      (powerupName === "Hint Boost" && alreadyUsed?.length > 0) ||
      (powerupName !== "Hint Boost" && alreadyUsed)
    ) {
      return res
        .status(400)
        .json({ message: "Powerup already used this round." });
    }

    // Deduct powerup from Profile tracking
    const profile = await Profile.findOneAndUpdate(
      {
        username,
        [`powerups.${POWERUP_FIELDS.get(powerupName)}`]: { $gt: 0 }
      },
      {
        $inc: { [`powerups.${POWERUP_FIELDS.get(powerupName)}`]: -1 }
      },
      { new: true }
    );

    if (!profile) {
      return res.status(400).json({ message: "Not enough powerups." });
    }

    const timeNow = new Date();

    // Update lobby player state to track powerup usage and apply powerup
    const update = {
      $set: {
        lastActivity: timeNow
      },
      $push: {
        chatMessages: boundedChatPush({
          sender: "System",
          message: `${username} used ${powerupName}.`,
          timestamp: timeNow
        })
      }
    };

    const path = `gameState.playerStates.${username}.powerups`;

    let revealed = [];

    if (powerupName === "Hint Boost") {
      const correctOption = lobby.gameState.question.correctOption;
      if (lobby.gameType.includes("classic")) {
        const all = [1, 2, 3, 4];
        const wrongOptions = all.filter((o) => o !== correctOption);
        revealed = wrongOptions.sort(() => 0.5 - Math.random()).slice(0, 2);
        update.$set[`${path}.Hint Boost`] = revealed;
      } else if (lobby.gameType.includes("knowledge")) {
        revealed = correctOption.slice(0, 2);
        update.$set[`${path}.Hint Boost`] = revealed;
      }
    } else if (powerupName === "Add Time") {
      update.$set[`${path}.Add Time`] = true;
      update.$set[`gameState.lastUpdate`] = new Date(
        new Date(lobby.gameState.lastUpdate).getTime() + 5000
      );
    } else if (powerupName === "Double Points") {
      update.$set[`${path}.Double Points`] = true;
    }

    const updatedLobby = await Lobby.findOneAndUpdate({ lobbyId }, update, {
      new: true
    });

    const socketIO = getSocketIO();
    if (powerupName === "Add Time") {
      emitState(lobbyId, updatedLobby, { serverTimeNow: timeNow });
    }

    socketIO
      .to(lobbyId)
      .emit("updateChat", { chatMessages: updatedLobby.chatMessages });

    res.json({
      hintBoost: revealed,
      powerups: profile.powerups,
      message: `${powerupName} used successfully.`
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error using powerup." });
  }
});

export default router;
