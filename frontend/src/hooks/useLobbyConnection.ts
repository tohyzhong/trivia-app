import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

export type Connection =
  "connecting" | "reconnecting" | "connected" | "blocked";

// Consecutive failed attempts before the player is told the server cannot be reached: the client
// backs off from 1 s to 5 s between attempts, so this is about 20 s of trying.
export const BLOCKED_AFTER_ERRORS = 6;
const RESYNC_ERROR_RETRY_MS = 2000;

/** Where the socket stands: `blocked` means repeated attempts to reach the server have failed. */
export function useConnection(socket: Socket | null) {
  const [connection, setConnection] = useState<Connection>(
    socket?.connected ? "connected" : "connecting"
  );
  const everConnected = useRef(Boolean(socket?.connected));
  const errors = useRef(0);

  useEffect(() => {
    if (!socket) return;
    const onConnect = () => {
      errors.current = 0;
      everConnected.current = true;
      setConnection("connected");
    };
    const onDisconnect = (reason: string) => {
      setConnection("reconnecting");
      // The client does not retry a close the server asked for; failed attempts then count as any other.
      if (reason === "io server disconnect") socket.connect();
    };
    const onError = () => {
      errors.current += 1;
      if (errors.current >= BLOCKED_AFTER_ERRORS) setConnection("blocked");
    };
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onError);
    if (socket.connected) onConnect();
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onError);
    };
  }, [socket]);

  const retry = useCallback(() => {
    errors.current = 0;
    setConnection(everConnected.current ? "reconnecting" : "connecting");
    socket?.connect();
  }, [socket]);

  return { connection, retry };
}

/**
 * On every connect, asks the server for the current state and hands it to `apply`. Returns whether
 * the answer for the current connection has arrived. A rate-limited or failed answer is asked for
 * again. `retryAfter` is whole seconds, as the server's limiter gives it.
 */
export function useResync<
  Reply extends { retryAfter?: number; error?: string }
>(socket: Socket | null, apply: (reply: Reply) => void): boolean {
  const [synced, setSynced] = useState(false);
  // The latest `apply`, so a new function identity does not ask the server again.
  const applyRef = useRef(apply);
  useEffect(() => {
    applyRef.current = apply;
  });

  useEffect(() => {
    if (!socket) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let latest = 0;

    const resync = async () => {
      const mine = ++latest;
      let reply: Reply;
      try {
        reply = await socket.emitWithAck("resync");
      } catch {
        reply = { error: "no answer" } as Reply;
      }
      // A newer connect or a disconnect has taken over from this question.
      if (cancelled || mine !== latest) return;
      if (!reply || reply.error || typeof reply.retryAfter === "number") {
        const wait =
          typeof reply?.retryAfter === "number"
            ? Math.max(reply.retryAfter, 1) * 1000
            : RESYNC_ERROR_RETRY_MS;
        timer = setTimeout(resync, wait);
        return;
      }
      applyRef.current(reply);
      setSynced(true);
    };
    const onConnect = () => {
      clearTimeout(timer);
      resync();
    };
    const onDisconnect = () => {
      latest++;
      clearTimeout(timer);
      setSynced(false);
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    if (socket.connected) resync();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, [socket]);

  return synced;
}
