import { getSocketIO } from "../socket.js";

/** Closes every open socket of a user whose session was revoked (password, role or account change). */
export function closeUserSockets(username) {
  try {
    getSocketIO().in(`user:${username}`).disconnectSockets(true);
  } catch {
    // The server has no Socket.IO instance (a script or a test): there is no socket to close.
  }
}
