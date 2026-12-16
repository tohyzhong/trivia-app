import React from "react";
import { IoIosInformationCircle } from "react-icons/io";
import type {
  KnowledgeQuestion,
  PlayerState,
  TeamStates
} from "../../../types/lobby";
import AnswerHistoryBar from "./AnswerHistoryBar";
import { useIsPhone } from "../../../hooks/useIsPhone";
import { playClickSound } from "../../../utils/soundManager";

interface KnowledgeHeaderProps {
  currentQuestion: number;
  totalQuestions: number;
  knowledgeQuestion: KnowledgeQuestion;
  answerRevealed: boolean;
  playerStates: Record<string, PlayerState>;
  teamStates?: TeamStates;
  user: string;
  onShowAnswer: () => void;
  // The round's buttons.
  children: React.ReactNode;
}

/** Question number and history, the answer once revealed, and the round's buttons. */
const KnowledgeHeader: React.FC<KnowledgeHeaderProps> = ({
  currentQuestion,
  totalQuestions,
  knowledgeQuestion,
  answerRevealed,
  playerStates,
  teamStates,
  user: loggedInUser,
  onShowAnswer,
  children
}) => {
  const phone = useIsPhone();

  return (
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
            Question {currentQuestion} / {totalQuestions}
          </p>
        )}
        <AnswerHistoryBar
          style={{ paddingLeft: "23px" }}
          teamStates={teamStates}
          playerStates={playerStates}
          user={loggedInUser}
        />
      </div>
      <div className="knowledge-question-answer">
        {answerRevealed ? (
          <>
            {knowledgeQuestion.createdBy && (
              <p className="contribution-credit">
                [Contributed by: {knowledgeQuestion.createdBy}]
              </p>
            )}
            <IoIosInformationCircle
              className="question-explanation-icon"
              title="Show explanation"
              onClick={() => {
                playClickSound();
                onShowAnswer();
              }}
            />
            <h4>{knowledgeQuestion.correctOption}</h4>
          </>
        ) : (
          <p>?</p>
        )}
      </div>
      <div className="advance-lobby-button-container">{children}</div>
    </div>
  );
};

export default KnowledgeHeader;
