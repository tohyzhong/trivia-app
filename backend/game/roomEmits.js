import { getSocketIO } from "../socket.js";

// The lobby-wide frames every membership or chat change sends from the lobby it just wrote.
export const emitUsers = (lobbyId, { players, host }) =>
  getSocketIO().to(lobbyId).emit("updateUsers", { players, host });

export const emitChat = (lobbyId, { chatMessages }) =>
  getSocketIO().to(lobbyId).emit("updateChat", { chatMessages });

export const emitJoinRequests = (lobbyId, joinRequests) =>
  getSocketIO().to(lobbyId).emit("updateJoinRequests", joinRequests);
