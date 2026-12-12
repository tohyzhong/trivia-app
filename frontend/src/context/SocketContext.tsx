import React, { useEffect } from "react";
import { createContext, useContext } from "react";
import socket from "../socket";

const SocketContext = createContext<typeof socket | null>(null);

export const SocketProvider = ({ children }: { children: React.ReactNode }) => {
  useEffect(() => {
    const handleForceDisconnect = (reason: string) => {
      socket.disconnect();
      alert(`${reason}`);
      setTimeout(() => {
        window.close();
      }, 3000);
    };

    socket.on("forceDisconnect", handleForceDisconnect);
    return () => {
      socket.off("forceDisconnect", handleForceDisconnect);
    };
  }, []);

  return (
    <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>
  );
};

export const useSocket = () => useContext(SocketContext);
