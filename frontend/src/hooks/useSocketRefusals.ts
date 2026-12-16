import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "../redux/store";
import { useSocket } from "../context/useSocket";
import { OUTDATED_EVENT, OUTDATED_MESSAGE } from "../utils/clientVersion";
import { useEndSession } from "./useEndSession";

// Wait before connecting again after the server could not check the session.
const SESSION_CHECK_RETRY = 5000;

/**
 * Acts on what the server refuses: signs out a player whose session the live connection no longer
 * accepts. Returns whether this build is outdated and the page must be reloaded.
 */
export const useSocketRefusals = () => {
  const endSession = useEndSession();
  const signedIn = Boolean(
    useSelector((state: RootState) => state.user.username)
  );
  const socket = useSocket();

  // The server answers 426 to a build that predates its protocol: the player must reload.
  const [outdated, setOutdated] = useState(false);
  useEffect(() => {
    const show = () => setOutdated(true);
    window.addEventListener(OUTDATED_EVENT, show);
    return () => window.removeEventListener(OUTDATED_EVENT, show);
  }, []);

  // The socket refuses a session the server no longer accepts and then stops retrying. A session
  // check that failed on the server says nothing about the session, so it is tried again.
  useEffect(() => {
    if (!signedIn || !socket) return;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const handleConnectError = (err: Error) => {
      if (err.message === "Authentication error") endSession();
      if (err.message === OUTDATED_MESSAGE) setOutdated(true);
      if (err.message === "Session check failed") {
        clearTimeout(retry);
        retry = setTimeout(() => socket.connect(), SESSION_CHECK_RETRY);
      }
    };
    socket.on("connect_error", handleConnectError);
    return () => {
      clearTimeout(retry);
      socket.off("connect_error", handleConnectError);
    };
  }, [signedIn, socket, endSession]);

  return outdated;
};
