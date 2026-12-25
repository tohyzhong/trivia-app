import React from "react";
import { useReportError } from "../../../hooks/useReportError";
import { playClickSound } from "../../../utils/soundManager";
import type { OwnSelection } from "../../../types/lobby";
import { sendReady, setLock } from "./roundRequests";
import type { RoundView } from "./roundView";

interface RoundActionsProps {
  lobbyId: string;
  round: number;
  isLastRound: boolean;
  view: RoundView;
  hasAnswer: boolean;
  locked: boolean;
  onOwnSelection: (selection: OwnSelection) => void;
  /** What the mode calls a round. */
  unit?: string;
}

/** Lock in / Unlock while the round is open, Ready while the intermission runs. */
const RoundActions: React.FC<RoundActionsProps> = ({
  lobbyId,
  round,
  isLastRound,
  view,
  hasAnswer,
  locked,
  onOwnSelection,
  unit = "Question"
}) => {
  const reportError = useReportError();
  const run = (request: () => Promise<unknown>) => {
    playClickSound();
    request().catch(reportError);
  };

  if (view.revealed) {
    const countdown =
      view.intermissionLeftS === null ? "" : ` (${view.intermissionLeftS}s)`;
    const next = isLastRound ? "Results" : `Next ${unit}`;
    return (
      <button
        className="advance-lobby-button"
        onClick={() => run(() => sendReady(lobbyId, round))}
        disabled={view.ready}
      >
        {view.ready
          ? `Waiting for others: ${view.readyCount}/${view.playerCount} ready${countdown}`
          : `Ready → ${next}${countdown}`}
      </button>
    );
  }

  return (
    <button
      className="advance-lobby-button"
      onClick={() =>
        run(() => setLock(lobbyId, round, !locked, onOwnSelection))
      }
      disabled={view.timeUp || (!locked && !hasAnswer)}
    >
      {locked ? "Unlock" : "Lock in"}
      {view.lockedCount > 0 &&
        ` (${view.lockedCount}/${view.playerCount} locked)`}
    </button>
  );
};

export default RoundActions;
