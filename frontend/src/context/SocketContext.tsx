import React from "react";
import { createContext, useContext } from "react";
import { io } from "socket.io-client";
import { CLIENT_PROTOCOL } from "../utils/clientVersion";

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

const SocketContext = createContext<typeof socket | null>(null);

export const SocketProvider = ({ children }: { children: React.ReactNode }) => (
  <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>
);

export const useSocket = () => useContext(SocketContext);
