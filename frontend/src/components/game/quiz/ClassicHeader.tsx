import React from "react";
import type { PlayerState, TeamStates } from "../../../types/lobby";
import AnswerHistoryBar from "./AnswerHistoryBar";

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
}) => (
  <div className="question-header-details">
    <div className="question-number-container">
      <p>
        Question {currentQuestion} / {totalQuestions}
      </p>
      <AnswerHistoryBar
        teamStates={teamStates}
        playerStates={playerStates}
        user={user}
      />
    </div>

    {children}
    <p>Category: {category}</p>
  </div>
);

export default ClassicHeader;
