import * as crypto from "node:crypto";
import { getSocketIO } from "../../socket.js";
import Lobby from "../../models/Lobby.js";
import Profile from "../../models/Profile.js";
import { PHASE, newPlayerState } from "../../game/transition.js";
import { isDuplicateKey } from "../../utils/http.js";
import { systemLine } from "../../game/chat.js";
import { modeOf } from "../../game/rules.js";
import { balanceOf } from "../../game/wallet.js";
import { joinLobbyRoom } from "../../game/membership.js";
import { BADGE_FIELDS, badgeOf } from "../../game/playerBadge.js";
import { insertWithCode } from "./code.js";

// Matches the `gameType` ("<mode>-<format>") of one format, for a Mongo filter.
export const GAME_TYPE_OF = { classic: /-classic$/, knowledge: /-knowledge$/ };

export const STARTED_MESSAGE = "The game has already started.";

// A guest has no profile: the default picture, no coins and no power-ups.
const GUEST_PLAYER = { profilePicture: "", currency: 0, powerups: {} };

const playerOf = ({ username, guest }) =>
  guest
    ? GUEST_PLAYER
    : Profile.findOne(
        { username },
        {
          _id: 0,
          profilePicture: 1,
          coins: 1,
          currency: 1,
          powerups: 1,
          ...BADGE_FIELDS
        }
      ).lean();

// The status and message that refuse a create, in the order they apply, or undefined.
function refusal({ playerDoc, inLobby, categories, gameType }, user) {
  if (user.guest && modeOf(gameType) !== "solo")
    return [403, "Create an account to play with others."];
  if (!playerDoc) return [404, "Player not found."];
  if (inLobby) return [409, "Player already in a lobby."];
  if (categories?.length === 0) return [400, "No categories found."];
  if (user.gameBan) return [400, "Player is banned."];
}

const startCategory = (categories) =>
  categories.includes("General") ? "General" : categories[0];

/**
 * Creates a lobby hosted by the caller and answers the request. `loadCategories` is given by the
 * classic route only: its list must not be empty, the lobby starts on one of them, and it rides in
 * the reply.
 */
export async function createLobby(req, res, gameSettings, loadCategories) {
  try {
    const categories = await loadCategories?.();
    const { gameType } = req.body;
    const { username } = req.user;
    const lobbyId = crypto.randomUUID();

    const [playerDoc, inLobby] = await Promise.all([
      playerOf(req.user),
      // A player is a key of `players`, which the index on `players` serves.
      Lobby.collection.findOne(
        { [`players.${username}`]: { $exists: true } },
        { projection: { _id: 1 } }
      )
    ]);

    const refused = refusal(
      { playerDoc, inLobby, categories, gameType },
      req.user
    );
    if (refused) return res.status(refused[0]).json({ message: refused[1] });

    const lobby = {
      lobbyId,
      status: "waiting",
      host: username,
      players: {
        [username]: {
          ready: false,
          profilePicture: playerDoc.profilePicture,
          // a guest has no account, so no level to show
          ...(!req.user.guest && badgeOf(playerDoc))
        }
      },
      gameType,
      ...(req.user.guest && { guest: true }),
      gameSettings: {
        ...gameSettings,
        ...(categories && { categories: [startCategory(categories)] }),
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
      chatMessages: [systemLine(`${username} has created the lobby.`)],
      lastActivity: new Date()
    };

    if (!(await insertWithCode(lobby))) {
      return res
        .status(503)
        .json({ message: "Could not create a room code. Please try again." });
    }
    await joinLobbyRoom(getSocketIO(), username, lobbyId);
    return res.status(201).json({
      lobbyId,
      message: "Lobby created successfully",
      categories,
      currency: balanceOf(playerDoc),
      powerups: playerDoc.powerups,
      status: lobby.status
    });
  } catch (error) {
    // A second create by the same host passes the checks above together with the first.
    if (isDuplicateKey(error)) {
      return res.status(409).json({ message: "Player already in a lobby." });
    }
    console.error(error);
    res.status(500).json({ message: "Error creating lobby" });
  }
}
