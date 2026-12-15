import { useCallback, useRef, useState } from "react";

/**
 * Runs one async action at a time. A second call while one is running is ignored,
 * so a double click cannot send the same request twice. `busy` is for disabling the buttons.
 */
export const useBusy = () => {
  // The ref blocks a second click in the same tick, before the state update has rendered.
  const running = useRef(false);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (action: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  return { busy, run };
};
