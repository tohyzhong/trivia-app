import React, { useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import AnswerPopup from "./AnswerPopup";
import type { KnowledgeQuestion, PlayerState } from "../../../types/lobby";
import type { RoundProps } from "./roundProps";
import { useKnowledgeAnswer } from "./useKnowledgeAnswer";
import KnowledgeHeader from "./KnowledgeHeader";
import QuestionImage from "./QuestionImage";
import KnowledgeAnswerInput from "./KnowledgeAnswerInput";
import PlayersAnswers from "./PlayersAnswers";
import SubmittedAnswer from "./SubmittedAnswer";
import { useIsPhone } from "../../../hooks/useIsPhone";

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
  const phone = useIsPhone();
  const answer = useKnowledgeAnswer({
    lobbyId,
    currentQuestion,
    optionSelected,
    onOwnSelection,
    inputsDisabled
  });

  // Answer popup (for long answers), open over the question it was asked for only.
  const [shownFor, setShownFor] = useState<string | null>(null);
  const verdict = verdictClass(playerStates[loggedInUser], currentQuestion);

  return (
    <div className="knowledge-question-display">
      {shownFor === knowledgeQuestion.question && (
        <AnswerPopup
          question={knowledgeQuestion}
          setActive={() => setShownFor(null)}
        />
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
          onShowAnswer={() => setShownFor(knowledgeQuestion.question)}
        >
          {!phone && renderActions(answer.typed !== optionSelected)}
        </KnowledgeHeader>

        <QuestionImage src={knowledgeQuestion.question} />

        <KnowledgeAnswerInput
          className={answerRevealed ? verdict : ""}
          placeholder={answer.placeholder}
          value={inputsDisabled ? optionSelected : answer.answerInput}
          onChange={answer.setAnswerInput}
          onSubmit={answer.sendAnswer}
          disabled={inputsDisabled}
          canConfirm={answer.canConfirm}
        />

        <SubmittedAnswer
          answer={optionSelected}
          round={currentQuestion}
          revealed={answerRevealed}
          teamStates={teamStates}
          playerStates={playerStates}
          user={loggedInUser}
        />
        {phone && renderActions(answer.typed !== optionSelected)}
      </div>
    </div>
  );
};

export default Knowledge;
