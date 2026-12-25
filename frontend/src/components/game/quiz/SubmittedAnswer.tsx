import React from "react";
import type { PlayerState, TeamStates } from "../../../types/lobby";
import ScoreLine from "./ScoreLine";

/** The answer the server holds from the player for the open round, and the score. */
const SubmittedAnswer: React.FC<{
  answer: string;
  playerStates: Record<string, PlayerState>;
  teamStates?: TeamStates;
  user: string;
}> = ({ answer, ...score }) => (
  <>
    <p className="submitted-answer-display">Submitted: {answer}</p>
    <ScoreLine className="knowledge-score-display" {...score} />
  </>
);

export default SubmittedAnswer;
