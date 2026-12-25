import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { useSocket } from "../../../context/useSocket";
import { useRoundClock } from "../../../hooks/useRoundClock";
import { ownCutoff, roundView } from "./roundView";
import { isOut, isSudden, powerupRefusal } from "./livesView";
import { useOwnPick } from "./useOwnPick";
import type { GameState } from "../../../types/lobby";

/** The player's own side of the open round: their pick, the lock, and the clock. */
export function useQuizRound(
  gameState: GameState,
  serverNow: Date,
  timeLimit: number,
  totalQuestions: number
) {
  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const socket = useSocket();
  const pick = useOwnPick(gameState);
  const answerRevealed = gameState.answerRevealed ?? false;

  // The server closes and opens every round: the screen only shows the time it published.
  const now = useRoundClock(
    socket,
    serverNow,
    answerRevealed ? null : ownCutoff(gameState, loggedInUser, timeLimit)
  );
  const view = roundView(gameState, now, loggedInUser, timeLimit);
  // A player who is out watches.
  const out = isOut(gameState.playerStates, loggedInUser);
  const inputsDisabled = out || answerRevealed || pick.locked || view.timeUp;

  // Why each power-up is off the table, if it is.
  const refusal = (name: string) =>
    powerupRefusal(
      name,
      out,
      isSudden(gameState.currentQuestion, totalQuestions)
    );

  return { ...pick, answerRevealed, view, inputsDisabled, refusal };
}
