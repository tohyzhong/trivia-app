import React, { useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { IoIosInformationCircle } from "react-icons/io";
import Explanation from "./Explanation";
import { playClickSound } from "../../../utils/soundManager";
import type { ClassicQuestion } from "../../../types/lobby";
import type { RoundProps } from "./roundProps";
import { useSubmitAnswer } from "./submitAnswer";
import { useVisibleText } from "../../../hooks/useVisibleText";
import ClassicHeader from "./ClassicHeader";
import { ownAnswerHistory } from "./ownAnswerHistory";
import ScoreLine from "./ScoreLine";
import { useHintedOptions } from "./useHintedOptions";
import ClassicOptions from "./ClassicOptions";

interface ClassicQuestionProps extends RoundProps {
  classicQuestion: ClassicQuestion;
  optionSelected: number;
}

const Classic: React.FC<ClassicQuestionProps> = ({
  lobbyId,
  currentQuestion,
  totalQuestions,
  classicQuestion,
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
  const visibleText = useVisibleText();
  const hintRevealedOptions = useHintedOptions(currentQuestion);

  // Option submission
  const submitAnswer = useSubmitAnswer(
    lobbyId,
    currentQuestion,
    onOwnSelection
  );
  const handleSubmit = async (option: number) => {
    playClickSound();
    await submitAnswer(option);
  };

  // Explanation popup
  const [showExplanation, setShowExplanation] = useState<boolean>(false);
  const handleIconClick = () => {
    playClickSound();
    setShowExplanation(true);
  };

  const votes =
    ownAnswerHistory(teamStates, playerStates, loggedInUser)[currentQuestion]
      ?.votes ?? {};
  return (
    <div className="question-details">
      {showExplanation && (
        <Explanation
          setActive={setShowExplanation}
          explanation={classicQuestion.explanation}
        />
      )}
      <ClassicHeader
        currentQuestion={currentQuestion}
        totalQuestions={totalQuestions}
        category={classicQuestion.category}
        playerStates={playerStates}
        teamStates={teamStates}
        user={loggedInUser}
      >
        {renderActions(false)}
      </ClassicHeader>

      <ScoreLine
        className="score-display"
        teamStates={teamStates}
        playerStates={playerStates}
        user={loggedInUser}
      />

      <div className="question-question">
        {visibleText(classicQuestion.question)}
        {answerRevealed && (
          <IoIosInformationCircle
            className="question-explanation-icon"
            onClick={handleIconClick}
          />
        )}
      </div>
      <ClassicOptions
        classicQuestion={classicQuestion}
        optionSelected={optionSelected}
        answerRevealed={answerRevealed}
        inputsDisabled={inputsDisabled}
        hintRevealedOptions={hintRevealedOptions}
        votes={teamStates && answerRevealed ? votes : {}}
        profilePictures={profilePictures}
        onSelect={handleSubmit}
      />
    </div>
  );
};

export default Classic;
