import Lobby from "../../models/Lobby.js";
import { getSocketIO } from "../../socket.js";
import { listedCategories } from "../../utils/categories.js";
import { schemas, validate } from "../../utils/validate.js";
import { emitState, tryTick } from "../../game/clock.js";
import { joinLobbyRoom } from "../../game/membership.js";
import { PHASE, writeLobby } from "../../game/transition.js";
import { ownSelection, publicGameState } from "../../game/publicState.js";
import { memeModeRefusal } from "../../game/twentyqJudge.js";
import { emitChat, emitUsers } from "../../game/roomEmits.js";
import {
  boundedChatPush,
  connectAnnounceDue,
  systemLine
} from "../../game/chat.js";
import router, { knowledgeRouter } from "./router.js";
import { formatOf } from "../../game/rules.js";
import {
  UNFIT_MESSAGE,
  rulesetFits,
  storedModeFilter
} from "../../game/rulesets.js";
import { GAME_TYPE_OF } from "./shared.js";
import { chooseTeam, sendSquadLine } from "./squad.js";
import { squadLines } from "../../game/squads.js";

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
        },
        squadChat: squadLines(updatedLobby.gameState, username)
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
    const { message, team } = req.body;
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
    if (team) return await sendSquadLine(req, res, newChatMessage);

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

const teamGuards = [validate({ body: schemas.team })];
router.post("/team/:lobbyId", teamGuards, chooseTeam);
knowledgeRouter.post("/team/:lobbyId", teamGuards, chooseTeam);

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
    { gameType: 1, "gameState.phase": 1 }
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
  // A waiting lobby of this format refused the write: its mode moved after it was checked.
  if (current.gameState.phase === PHASE.LOBBY) {
    return res
      .status(409)
      .json({ message: "The settings changed, try again." });
  }
  return res.status(409).json({
    message: "Settings cannot be changed after the game has started."
  });
}

/**
 * Judges the mode on the settings as they would be stored, the request over the stored ones.
 * Returns whether they fit, with the filter term that holds the write to the stored mode the
 * answer was given for, or null when no lobby matches `waiting`.
 */
async function checkMode(waiting, requested) {
  const current = await Lobby.collection.findOne(waiting, {
    projection: {
      gameType: 1,
      "gameSettings.ruleset": 1,
      "gameSettings.teams": 1,
      "gameSettings.lives": 1
    }
  });
  if (!current) return null;
  return {
    fits: rulesetFits(current.gameType, {
      ...current.gameSettings,
      ...requested
    }),
    unchanged: storedModeFilter(current.gameSettings ?? {})
  };
}

// Meme 20 Questions is saved only by an account, and only while its judge is switched on.
async function playableMode(req, res, next) {
  try {
    const stored = await Lobby.collection.findOne(
      { lobbyId: req.params.lobbyId },
      { projection: { "gameSettings.ruleset": 1 } }
    );
    const refused = memeModeRefusal(
      { ...stored?.gameSettings, ...req.body.gameSettings },
      req.user.guest
    );
    if (refused) return res.status(refused[0]).json(refused[1]);
    next();
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error updating game settings" });
  }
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

    const waiting = {
      lobbyId,
      [`players.${username}`]: { $exists: true },
      host: username,
      gameType: GAME_TYPE_OF[format],
      "gameState.phase": PHASE.LOBBY
    };
    const mode = await checkMode(waiting, gameSettings);
    if (!mode) {
      return await refuseSettings(res, { lobbyId, host: username, format });
    }
    if (!mode.fits) {
      return res.status(400).json({ message: UNFIT_MESSAGE });
    }

    const updatedLobby = await writeLobby(
      { ...waiting, ...mode.unchanged },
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
  playableMode,
  knownCategories
];
router.post(
  "/updateSettings/:lobbyId",
  settingsGuards,
  saveSettings("classic")
);
knowledgeRouter.post(
  "/updateSettings/:lobbyId",
  [
    validate({ body: schemas.knowledgeSettings }),
    noCommunityForGuests,
    playableMode
  ],
  saveSettings("knowledge")
);
