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
