import React from "react";
import RoundActions from "./RoundActions";
import { useQuizRound } from "./useQuizRound";
import { isFinalRound } from "./livesView";
import type { GameState } from "../../../types/lobby";

/** The player's side of the open round, with the buttons that go with it. */
export function useRoundControls({
  lobbyId,
  gameState,
  serverNow,
  timeLimit,
  totalQuestions,
  unit,
  maxLives
}: {
  lobbyId: string;
  gameState: GameState;
  serverNow: Date;
  timeLimit: number;
  totalQuestions: number;
  /** What the mode calls a round. */
  unit: string;
  /** The lives each player started with, in a Last Meme Standing match. */
  maxLives?: number;
}) {
  const { hasPick, locked, ...round } = useQuizRound(
    gameState,
    serverNow,
    timeLimit,
    totalQuestions
  );
  // `unconfirmed`: the screen holds text the server has not stored, which Lock in would not lock.
  const renderActions = (unconfirmed: boolean) => (
    <RoundActions
      lobbyId={lobbyId}
      round={gameState.currentQuestion}
      isLastRound={isFinalRound(gameState, totalQuestions, maxLives)}
      view={round.view}
      hasAnswer={!unconfirmed && hasPick}
      locked={locked}
      onOwnSelection={round.applyOwnSelection}
      unit={unit}
    />
  );

  return { ...round, renderActions };
}
