import { getSocketIO } from "../socket.js";

// The lobby-wide frames every membership or chat change sends from the lobby it just wrote.
export const emitUsers = (lobbyId, { players, host }) =>
  getSocketIO().to(lobbyId).emit("updateUsers", { players, host });

export const emitChat = (lobbyId, { chatMessages }) =>
  getSocketIO().to(lobbyId).emit("updateChat", { chatMessages });

export const emitJoinRequests = (lobbyId, joinRequests) =>
  getSocketIO().to(lobbyId).emit("updateJoinRequests", joinRequests);

// To every tab of one account, wherever it is: it is out of this lobby, having left or been kicked.
export const emitOut = (username, lobbyId) =>
  getSocketIO().to(`user:${username}`).emit("updateKick", lobbyId);

// A team chat line goes to its readers one by one, never to the lobby room.
export const emitSquadChat = (usernames, chatMessage) => {
  for (const username of usernames) {
    getSocketIO()
      .to(`user:${username}`)
      .emit("updateSquadChat", { chatMessage });
  }
};

// Tells an account's open sockets its new coin balance. It never throws: the balance is already
// written, so a notice that fails must neither fail the request nor read as a failed write.
export function emitBalance(username, currency) {
  try {
    getSocketIO().to(`user:${username}`).emit("updateCurrency", currency);
  } catch (error) {
    console.error(`No balance update sent to ${username}:`, error);
  }
}

// Tells each credited player's open sockets the new balance.
export function emitBalances(credited) {
  for (const { username, currency } of credited) {
    emitBalance(username, currency);
  }
}
