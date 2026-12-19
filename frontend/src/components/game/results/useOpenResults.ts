import { useEffect, useState } from "react";
import type { MatchResult } from "../../../types/lobby";

const recall = (key: string) => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};

/** Stores the match that was closed, or with `null` forgets it. */
const remember = (key: string, match: string | null) => {
  try {
    if (match) sessionStorage.setItem(key, match);
    else sessionStorage.removeItem(key);
  } catch {
    // Storage is blocked: a reload then shows the results again.
  }
};

/**
 * A finished match's results until the player closes them. The choice outlives a reconnect and a
 * reload, and is dropped once the loaded lobby has no results to show, so the next ones appear.
 */
export function useOpenResults(
  lobbyId: string,
  loaded: boolean,
  results?: Record<string, MatchResult>
) {
  const key = `results-closed:${lobbyId}`;
  // A match has no id: its results are what tells it from another one.
  const match = results ? JSON.stringify(results) : null;
  // Writing to storage renders nothing, and it may be blocked.
  const [closed, setClosed] = useState<string | null>(null);

  const over = loaded && !match;
  if (over && closed !== null) setClosed(null);
  useEffect(() => {
    if (over) remember(key, null);
  }, [key, over]);

  const open = match !== null && match !== closed && match !== recall(key);
  return {
    results: open ? results : undefined,
    close: () => {
      remember(key, match);
      setClosed(match);
    }
  };
}
