import Lobby from "../models/Lobby.js";
import { getSocketIO } from "../socket.js";
import { boundedChatPipeline, systemLine } from "./chat.js";
import { emitState } from "./clock.js";
import { tryFinishEarly } from "./earlyFinish.js";
import { memberOf } from "./membership.js";
import { PHASE, writeLobby } from "./transition.js";

const playerCount = { $size: { $objectToArray: "$players" } };

// Removes `username` from the lobby and returns the lobby after, or "deleted" when they were the
// last player and the lobby went with them in one delete. During a match the player's results
// stay and the player is marked absent; in a waiting lobby the player's state goes too. A
// concurrent leave moves the count between the two writes, so the pair is tried twice.
async function removePlayer(lobbyId, username) {
  const message = systemLine(`${username} has left.`);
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
        [`connectAnnounced.${username}`]: "$$REMOVE",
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

/**
 * Takes the player out of the lobby and tells the room: the roster, the host when they were it,
 * the state of the match, and a round the others were waiting on. False when they were not in it.
 */
export async function leaveLobby(lobbyId, username) {
  const lobby = await removePlayer(lobbyId, username);
  if (!lobby) return false;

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
  return true;
}
