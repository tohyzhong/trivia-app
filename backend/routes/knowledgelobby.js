import express from "express";
import * as crypto from "node:crypto";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { z } from "zod";
import { suggestAnswerNames } from "../game/answerSearch.js";
import { PHASE, isDuplicateKey, newPlayerState } from "../game/transition.js";
import { joinLobbyRoom } from "../game/membership.js";
import { getSocketIO } from "../socket.js";
import { saveSettings } from "./lobby.js";
import { clientKey, limiter } from "../utils/limits.js";
import { escapeRegex, schemas, validate } from "../utils/validate.js";
import { requireVerified } from "./authMiddleware.js";

// Use /api/knowledgelobby/*
const router = express.Router();

const createGuards = [
  requireVerified,
  validate({ body: schemas.knowledgeLobbyCreate })
];
// A player can type quickly, but never faster than the client's own pause between searches.
const suggestGuards = [
  limiter({
    name: "answer-search",
    limit: 120,
    windowMs: 60_000,
    key: (req) => req.user?.username ?? clientKey(req.ip)
  }),
  validate({ query: z.strictObject({ q: z.string().max(100) }) })
];

const searchGuards = [validate({ query: schemas.textSearch })];

// Create a new lobby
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
    if (playerDoc.gameBan) {
      return res.status(400).json({ message: "Player is banned." });
    }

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
        community: false, // Either community questions or entire generated question bank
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

// Settings updates for knowledge mode
router.post(
  "/updateSettings/:lobbyId",
  [validate({ body: schemas.knowledgeSettings })],
  saveSettings
);

// Searching possible answer inputs
router.get("/search-inputs", searchGuards, async (req, res) => {
  try {
    const query = req.query.query?.toLowerCase() || "";

    if (query === "") {
      return res.status(200).json([]);
    }

    const matchingAnswers = await KnowledgeQuestion.find(
      {
        correctOption: { $regex: escapeRegex(query), $options: "i" }
      },
      { _id: 0, correctOption: 1 }
    )
      .select("correctOption")
      .lean()
      .limit(5);

    return res.status(200).json(matchingAnswers);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error fetching searches" });
  }
});

// Names a player may type as an answer. It takes no lobby, so it cannot say which name is right.
router.get("/search", suggestGuards, async (req, res) => {
  try {
    return res.status(200).json(await suggestAnswerNames(req.query.q));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error fetching searches" });
  }
});

export default router;
