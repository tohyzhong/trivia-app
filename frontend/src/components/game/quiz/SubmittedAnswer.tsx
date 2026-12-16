import React from "react";
import type { PlayerState, TeamStates } from "../../../types/lobby";
import { useIsPhone } from "../../../hooks/useIsPhone";
import ScoreLine from "./ScoreLine";
import VerdictMark from "./VerdictMark";

/** The answer the server holds from the player, marked at the reveal, and the score. */
const SubmittedAnswer: React.FC<{
  answer: string;
  round: number;
  revealed: boolean;
  playerStates: Record<string, PlayerState>;
  teamStates?: TeamStates;
  user: string;
}> = ({ answer, round, revealed, ...score }) => {
  // A wide screen tells right from wrong by the input's colour.
  const marked = useIsPhone() && revealed;
  const verdict = score.playerStates[score.user]?.answerHistory?.[round];

  return (
    <>
      <p className="submitted-answer-display">
        Submitted: {answer}{" "}
        {marked && <VerdictMark correct={verdict === "correct"} />}
      </p>
      <ScoreLine className="knowledge-score-display" {...score} />
    </>
  );
};

export default SubmittedAnswer;
