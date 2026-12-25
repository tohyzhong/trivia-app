import React from "react";
import type { PlayerState, TeamStates } from "../../../types/lobby";
import AnswerHistoryBar from "./AnswerHistoryBar";
import { roundLabel } from "./livesView";
import LivesBanner from "./LivesBanner";
import { useIsPhone } from "../../../hooks/useIsPhone";

interface ClassicHeaderProps {
  currentQuestion: number;
  totalQuestions: number;
  category: string;
  playerStates: Record<string, PlayerState>;
  teamStates?: TeamStates;
  user: string;
  // The round's buttons.
  children: React.ReactNode;
}

/** Question number and history, the round's buttons, and the category. */
const ClassicHeader: React.FC<ClassicHeaderProps> = ({
  currentQuestion,
  totalQuestions,
  category,
  playerStates,
  teamStates,
  user,
  children
}) => {
  const phone = useIsPhone();

  return (
    <>
      <div className="question-header-details">
        <div className="question-number-container">
          {/* A phone shows the number in its top bar. */}
          {!phone && <p>{roundLabel(currentQuestion, totalQuestions)}</p>}
          <AnswerHistoryBar
            teamStates={teamStates}
            playerStates={playerStates}
            user={user}
          />
        </div>

        {children}
        <p>Category: {category}</p>
      </div>
      <LivesBanner
        playerStates={playerStates}
        round={currentQuestion}
        rounds={totalQuestions}
      />
    </>
  );
};

export default ClassicHeader;
