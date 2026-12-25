import Lobby from "../models/Lobby.js";
import { emitJoinRequests, emitUsers } from "./roomEmits.js";

/** The filter that matches the lobbies the account is a player of. */
export const memberOf = (username) => ({
  [`players.${username}`]: { $exists: true }
});

/** The lobby the database says the account is in (the client never names a room), or null. */
export const lobbyOf = (username, projection) =>
  Lobby.collection.findOne(memberOf(username), {
    projection: { _id: 0, ...projection }
  });

/** Whether the account is a player of the lobby right now. */
export const isMember = async (username, lobbyId) =>
  Boolean(
    await Lobby.collection.findOne(
      { lobbyId, ...memberOf(username) },
      { projection: { _id: 1 } }
    )
  );

/**
 * The lines `reported` wrote in a lobby, for a report by `reporter`: only a player of that lobby may
 * have its chat read, so anyone else, and a lobby with no chat, gets null.
 */
export async function reportedChat(reported, lobbyId, reporter) {
  if (!(await isMember(reporter, lobbyId))) return null;
  const lobby = await Lobby.findOne({ lobbyId: { $eq: lobbyId } });
  return lobby?.chatMessages?.filter((m) => m.sender === reported) ?? null;
}

// Writes `picture` into the entry at `path` of every lobby that has one; answers those lobbies.
async function repicture(path, picture) {
  const entry = { [path]: { $exists: true } };
  const found = await Lobby.collection
    .find(entry, { projection: { lobbyId: 1 } })
    .toArray();
  const written = await Promise.all(
    found.map(({ lobbyId }) =>
      Lobby.collection.findOneAndUpdate(
        { lobbyId, ...entry },
        { $set: { [`${path}.profilePicture`]: picture } },
        { returnDocument: "after" }
      )
    )
  );
  // One whose entry went in the meantime answers null.
  return written.filter(Boolean);
}

/**
 * Gives the lobby copies of the account's profile picture the path `picture` and tells those rooms.
 * Join requests go first, so an approval in between carries the new path into `players`.
 */
export async function replaceLobbyPicture(username, picture) {
  for (const lobby of await repicture(`joinRequests.${username}`, picture))
    emitJoinRequests(lobby.lobbyId, lobby.joinRequests);
  for (const lobby of await repicture(`players.${username}`, picture))
    emitUsers(lobby.lobbyId, lobby);
}

/**
 * Puts every socket of the account in the lobby's room, then checks the membership again: a kick
 * that landed after the caller's check has already emptied the room, so the join would outlive it.
 * A recheck that fails leaves the room (the player may be gone) and is logged, never thrown: the
 * caller's own write has already committed.
 * @param {import("socket.io").Server} io
 * @param {string} username
 * @param {string} lobbyId
 */
export async function joinLobbyRoom(io, username, lobbyId) {
  const sockets = io.in(`user:${username}`);
  sockets.socketsJoin(lobbyId);
  try {
    if (!(await isMember(username, lobbyId))) sockets.socketsLeave(lobbyId);
  } catch (error) {
    sockets.socketsLeave(lobbyId);
    console.error(
      "Could not recheck the membership of %s in lobby %s",
      username,
      lobbyId,
      error
    );
  }
}
