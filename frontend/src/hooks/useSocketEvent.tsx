import { useEffect, useRef } from "react";
import { useSocket } from "../context/useSocket";

/**
 * Runs `handler` for each `event` the shared socket receives while the component is mounted.
 * Only this hook's own listener is removed on unmount, so other listeners of the same event
 * stay. The newest `handler` is always the one called, without listening again.
 */
export function useSocketEvent<Args extends unknown[]>(
  event: string,
  handler: (...args: Args) => void
) {
  const socket = useSocket();
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });

  useEffect(() => {
    if (!socket) return;
    const own = (...args: Args) => latest.current(...args);
    socket.on(event, own);
    return () => {
      socket.off(event, own);
    };
  }, [socket, event]);
}
