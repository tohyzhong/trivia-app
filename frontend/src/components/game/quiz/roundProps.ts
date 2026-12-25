import type React from "react";
import type {
  OwnSelection,
  PlayerState,
  TeamStates
} from "../../../types/lobby";

/** What the screen of either question format is given. */
export interface RoundProps {
  lobbyId: string;
  currentQuestion: number;
  totalQuestions: number;
  onOwnSelection: (selection: OwnSelection) => void;
  inputsDisabled: boolean;
  answerRevealed: boolean;
  quickDraw?: boolean;
  playerStates: Record<string, PlayerState>;
  teamStates?: TeamStates;
  profilePictures: { [username: string]: string };
  // Lock in / Unlock during the round, Ready during the intermission; `unconfirmed` is an answer typed but not yet confirmed.
  renderActions: (unconfirmed: boolean) => React.ReactNode;
}
