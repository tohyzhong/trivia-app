import Lobby from "../models/Lobby.js";
import { getSocketIO } from "../socket.js";
import { PLAYABLE, draw } from "../game/questionBank.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import { schemas, validate } from "../utils/validate.js";
import { answerCutoff, usePowerup } from "../game/powerups.js";
import { ownSelection, publicGameState } from "../game/publicState.js";
import { arm, emitState, tryTick } from "../game/clock.js";
import { joinLobbyRoom } from "../game/membership.js";
import {
  PHASE,
  openedRound,
  transitionLobby,
  writeLobby
} from "../game/transition.js";
import { formatOf, modeOf } from "../game/rules.js";
import { addRoundRoutes } from "./round.js";
import {
  boundedChatPush,
  connectAnnounceDue,
  systemLine
} from "../game/chat.js";
import router from "./lobby/router.js";

addRoundRoutes(router);

const approvedCategories = async () => [
  ...(await ClassicQuestion.distinct("category", PLAYABLE)),
  "Community"
];

const powerupGuards = [validate({ body: schemas.powerup })];
const chatGuards = [validate({ body: schemas.chat })];

// Connect a player to a Solo lobby (DIFFERENT FROM JOINING A LOBBY)
router.post("/connect/:lobbyId", async (req, res) => {
  try {
    const { lobbyId } = req.params;
    const username = req.user.username;

    // A player who comes back finds a round that is due already closed.
    await tryTick(lobbyId);

    const now = new Date();
    const inLobby = { lobbyId, [`players.${username}`]: { $exists: true } };
    let updatedLobby = await Lobby.collection.findOneAndUpdate(
      inLobby,
      { $set: { lastActivity: now } },
      { returnDocument: "after" }
    );

    if (!updatedLobby) {
      return res.status(403).json({
        message: "Lobby not found or player not in lobby."
      });
    }

    // At most one "connected" line a minute per player, and none for a chat-banned one. The time
    // lives in the lobby document, so a second API instance cannot add a line the first just wrote.
    const announced = req.user.chatBan
      ? null
      : await Lobby.collection.findOneAndUpdate(
          { ...inLobby, ...connectAnnounceDue(username, now) },
          {
            $push: {
              chatMessages: boundedChatPush(
                systemLine(`${username} has connected.`, now)
              )
            },
            $set: { [`connectAnnounced.${username}`]: now }
          },
          { returnDocument: "after" }
        );
    if (announced) updatedLobby = announced;

    const socketIO = getSocketIO();
    // A tab opened after the player's other tabs joined the room is in it too; a banned player's are not.
    if (!req.user.gameBan) await joinLobbyRoom(socketIO, username, lobbyId);
    if (announced)
      socketIO
        .to(lobbyId)
        .emit("updateChat", { chatMessages: updatedLobby.chatMessages });
    socketIO.to(lobbyId).emit("updateUsers", {
      players: updatedLobby.players,
      host: updatedLobby.host
    });
    emitState(lobbyId, updatedLobby);

    return res.status(200).json({
      message: "Player connected successfully",
      lobbyDetails: {
        ...updatedLobby,
        // Throttle bookkeeping: undefined is left out of the JSON.
        connectAnnounced: undefined,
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

    const newChatMessage = systemLine(
      `${username} has updated the game settings.`
    );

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
        chatMessages: boundedChatPush(
          systemLine(`${username} used ${powerupName}.`, timeNow)
        )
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
      return res.status(404).json({ message: "Player not in game." });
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
