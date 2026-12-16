import React, { useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { playClickSound } from "../../../utils/soundManager";
import AnswerPopup from "./AnswerPopup";
import type { KnowledgeQuestion, PlayerState } from "../../../types/lobby";
import type { RoundProps } from "./roundProps";
import { useKnowledgeAnswer } from "./useKnowledgeAnswer";
import KnowledgeHeader from "./KnowledgeHeader";
import QuestionImage from "./QuestionImage";
import KnowledgeAnswerInput from "./KnowledgeAnswerInput";
import PlayersAnswers from "./PlayersAnswers";
import ScoreLine from "./ScoreLine";

interface KnowledgeQuestionProps extends RoundProps {
  knowledgeQuestion: KnowledgeQuestion;
  optionSelected: string;
}

// The server decides what counts as correct, so the colour follows its verdict, not exact text.
const verdictClass = (player: PlayerState | undefined, round: number) =>
  player?.answerHistory?.[round] === "correct"
    ? "answer-correct"
    : "answer-wrong";

const Knowledge: React.FC<KnowledgeQuestionProps> = ({
  lobbyId,
  currentQuestion,
  totalQuestions,
  knowledgeQuestion,
  optionSelected,
  onOwnSelection,
  inputsDisabled,
  answerRevealed,
  playerStates,
  teamStates,
  profilePictures,
  renderActions
}) => {
  const loggedInUser = useSelector((state: RootState) => state.user.username);

  const answer = useKnowledgeAnswer({
    lobbyId,
    currentQuestion,
    optionSelected,
    onOwnSelection,
    inputsDisabled
  });

  // Answer popup (for long answers)
  const [showAnswer, setShowAnswer] = useState<boolean>(false);
  const handleIconClick = () => {
    playClickSound();
    setShowAnswer(true);
  };

  return (
    <div className="knowledge-question-display">
      {showAnswer && (
        <AnswerPopup question={knowledgeQuestion} setActive={setShowAnswer} />
      )}

      {answerRevealed && (
        <PlayersAnswers
          round={currentQuestion}
          playerStates={playerStates}
          profilePictures={profilePictures}
        />
      )}

      <div
        className="knowledge-question-details"
        style={!answerRevealed ? { width: "95%", maxWidth: "95%" } : {}}
      >
        <KnowledgeHeader
          currentQuestion={currentQuestion}
          totalQuestions={totalQuestions}
          knowledgeQuestion={knowledgeQuestion}
          answerRevealed={answerRevealed}
          playerStates={playerStates}
          teamStates={teamStates}
          user={loggedInUser}
          onShowAnswer={handleIconClick}
        >
          {renderActions(answer.typed !== optionSelected)}
        </KnowledgeHeader>

        <QuestionImage src={knowledgeQuestion.question} />

        <KnowledgeAnswerInput
          className={
            answerRevealed
              ? verdictClass(playerStates[loggedInUser], currentQuestion)
              : ""
          }
          placeholder={answer.placeholder}
          value={inputsDisabled ? optionSelected : answer.answerInput}
          onChange={answer.setAnswerInput}
          onSubmit={answer.sendAnswer}
          disabled={inputsDisabled}
          canConfirm={answer.canConfirm}
        />

        <p className="submitted-answer-display">Submitted: {optionSelected}</p>

        <ScoreLine
          className="knowledge-score-display"
          teamStates={teamStates}
          playerStates={playerStates}
          user={loggedInUser}
        />
      </div>
    </div>
  );
};

export default Knowledge;
