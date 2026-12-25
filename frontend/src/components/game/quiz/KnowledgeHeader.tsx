import React from "react";
import type { PlayerState, TeamStates } from "../../../types/lobby";
import AnswerHistoryBar from "./AnswerHistoryBar";
import { roundLabel } from "./livesView";
import LivesBanner from "./LivesBanner";
import { useIsPhone } from "../../../hooks/useIsPhone";

interface KnowledgeHeaderProps {
  currentQuestion: number;
  totalQuestions: number;
  answerRevealed: boolean;
  playerStates: Record<string, PlayerState>;
  teamStates?: TeamStates;
  user: string;
  /** What the mode calls a round. */
  unit?: string;
  // The round's buttons.
  children: React.ReactNode;
}

/** Question number and history, the hidden answer's place, and the round's buttons. */
const KnowledgeHeader: React.FC<KnowledgeHeaderProps> = ({
  currentQuestion,
  totalQuestions,
  answerRevealed,
  playerStates,
  teamStates,
  user: loggedInUser,
  unit = "Question",
  children
}) => {
  const phone = useIsPhone();

  return (
    <>
      <div className="knowledge-question-header">
        <div
          className="question-number-answer-history"
          style={{
            width: "33%",
            alignItems: "center",
            justifyContent: "center",
            justifyItems: "center",
            display: "flex",
            textAlign: "left",
            paddingLeft: "23px",
            position: "relative"
          }}
        >
          {/* A phone shows the number in its top bar. */}
          {!phone && (
            <p style={{ width: "100%" }}>
              {roundLabel(currentQuestion, totalQuestions, unit)}
            </p>
          )}
          <AnswerHistoryBar
            style={{ paddingLeft: "23px" }}
            teamStates={teamStates}
            playerStates={playerStates}
            user={loggedInUser}
          />
        </div>
        {!answerRevealed ? (
          <div className="knowledge-question-answer">
            <p>?</p>
          </div>
        ) : (
          // Holds the place of the answer box, so the button does not move.
          !phone && <div className="reveal-header-gap" />
        )}
        <div className="advance-lobby-button-container">{children}</div>
      </div>
      <LivesBanner
        playerStates={playerStates}
        round={currentQuestion}
        rounds={totalQuestions}
      />
    </>
  );
};

export default KnowledgeHeader;
