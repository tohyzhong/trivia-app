import React from "react";
import { io } from "socket.io-client";
import { CLIENT_PROTOCOL } from "../utils/clientVersion";
import { SocketContext } from "./useSocket";

// The one socket of the app: a single owner, so every screen shares one connection.
const socket = io(import.meta.env.VITE_API_URL, {
  // WebSocket first; polling only where a network blocks WebSockets.
  transports: ["websocket", "polling"],
  // Without this a failed WebSocket attempt is an error; with it the next transport is tried.
  tryAllTransports: true,
  withCredentials: true,
  // The server refuses a build that predates its round protocol.
  auth: { clientVersion: CLIENT_PROTOCOL }
});

export const SocketProvider = ({ children }: { children: React.ReactNode }) => (
  <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>
);
export { useSocket } from "./useSocket";
