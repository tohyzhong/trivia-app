import Lobby from "../models/Lobby.js";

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
      `Could not recheck the membership of ${username} in lobby ${lobbyId}`,
      error
    );
  }
}
