import { useCallback, useRef } from "react";

/**
 * "The latest request wins": each call starts a turn and returns a check that is false once a later
 * turn has started. Starting a turn and ignoring the check drops whatever is still on its way.
 */
export function useLatestTurn() {
  const latest = useRef(0);
  return useCallback(() => {
    const turn = ++latest.current;
    return () => turn === latest.current;
  }, []);
}
