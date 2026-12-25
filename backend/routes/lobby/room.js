import Lobby from "../../models/Lobby.js";
import { getSocketIO } from "../../socket.js";
import { listedCategories } from "../../utils/categories.js";
import { schemas, validate } from "../../utils/validate.js";
import { emitState, tryTick } from "../../game/clock.js";
import { joinLobbyRoom } from "../../game/membership.js";
import { PHASE, writeLobby } from "../../game/transition.js";
import { ownSelection, publicGameState } from "../../game/publicState.js";
import { emitChat, emitUsers } from "../../game/roomEmits.js";
import {
  boundedChatPush,
  connectAnnounceDue,
  systemLine
} from "../../game/chat.js";
import router, { knowledgeRouter } from "./router.js";
import { formatOf } from "../../game/rules.js";
import { GAME_TYPE_OF } from "./shared.js";

const approvedCategories = async () => [
  ...(await listedCategories()),
  "Community"
];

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

    // A tab opened after the player's other tabs joined the room is in it too; a banned player's are not.
    if (!req.user.gameBan)
      await joinLobbyRoom(getSocketIO(), username, lobbyId);
    if (announced) emitChat(lobbyId, updatedLobby);
    emitUsers(lobbyId, updatedLobby);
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

    emitUsers(lobbyId, updateResult);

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

// The Community bank is unmoderated and names its contributors, so it takes an account.
function noCommunityForGuests(req, res, next) {
  const { categories, community } = req.body.gameSettings;
  if (req.user.guest && (community || categories?.includes("Community"))) {
    return res
      .status(400)
      .json({ message: "Community mode needs an account." });
  }
  next();
}

// Says why the guarded settings write stored nothing.
async function refuseSettings(res, { lobbyId, host, format }) {
  const current = await Lobby.findOne(
    { lobbyId, host },
    { gameType: 1 }
  ).lean();
  if (!current) {
    return res
      .status(404)
      .json({ message: "Lobby not found or access denied." });
  }
  if (formatOf(current.gameType) !== format) {
    return res
      .status(400)
      .json({ message: "These settings do not fit this lobby." });
  }
  return res.status(409).json({
    message: "Settings cannot be changed after the game has started."
  });
}

/** Saves already validated settings of one format for the host of a waiting lobby. */
const saveSettings = (format) => async (req, res) => {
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
        gameType: GAME_TYPE_OF[format],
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
      return await refuseSettings(res, { lobbyId, host: username, format });
    }

    emitChat(lobbyId, updatedLobby);
    getSocketIO().to(lobbyId).emit("updateSettings", {
      gameSettings: updatedLobby.gameSettings
    });

    return res
      .status(200)
      .json({ message: "Game settings updated successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error updating game settings" });
  }
};

const settingsGuards = [
  validate({ body: schemas.classicSettings }),
  noCommunityForGuests,
  knownCategories
];
router.post(
  "/updateSettings/:lobbyId",
  settingsGuards,
  saveSettings("classic")
);
knowledgeRouter.post(
  "/updateSettings/:lobbyId",
  [validate({ body: schemas.knowledgeSettings }), noCommunityForGuests],
  saveSettings("knowledge")
);
