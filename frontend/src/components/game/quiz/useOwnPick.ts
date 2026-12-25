import { useCallback, useState } from "react";
import { useSocketEvent } from "../../../hooks/useSocketEvent";
import type { GameState, OwnSelection } from "../../../types/lobby";

// A confirmation without a counter counts as the oldest.
const sequence = (selection: OwnSelection) => selection.seq ?? -Infinity;

// The confirmation of a pick can arrive by socket and by HTTP response in either order: within a
// round the one the server wrote last wins, whichever arrived last.
const newestPick = (current: OwnSelection | null, next: OwnSelection) =>
  !current ||
  next.round !== current.round ||
  sequence(next) >= sequence(current)
    ? next
    : current;

/** The player's pick in the open round and whether it is locked in. */
export function useOwnPick(gameState: GameState) {
  // The pick and whether it is locked in come from the server's own-selection message.
  const [ownSelection, setOwnSelection] = useState<OwnSelection | null>(
    gameState.ownSelection ?? null
  );
  const applyOwnSelection = useCallback(
    (next: OwnSelection) =>
      setOwnSelection((current) => newestPick(current, next)),
    []
  );
  useSocketEvent("ownSelection", applyOwnSelection);
  const current = ownSelection?.round === gameState.currentQuestion;
  const ownOption = current ? ownSelection.option : null;
  const locked =
    ownSelection?.round === gameState.currentQuestion && ownSelection.locked;
  const hasPick = ownOption !== null;

  const ownGuesses = current ? ownSelection.guesses : undefined;

  return { ownOption, ownGuesses, locked, hasPick, applyOwnSelection };
}
