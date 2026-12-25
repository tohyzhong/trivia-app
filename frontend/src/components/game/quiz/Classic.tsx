import React from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import ClassicQuestionBox from "./ClassicQuestionBox";
import { playClickSound } from "../../../utils/soundManager";
import type { ClassicQuestion } from "../../../types/lobby";
import type { RoundProps } from "./roundProps";
import { useSubmitAnswer } from "./submitAnswer";
import ClassicHeader from "./ClassicHeader";
import { ownAnswerHistory } from "./ownAnswerHistory";
import ScoreLine from "./ScoreLine";
import { useHintedOptions } from "./useHintedOptions";
import ClassicOptions from "./ClassicOptions";
import RevealPanel from "./RevealPanel";
import { useIsPhone } from "../../../hooks/useIsPhone";
import { isOut } from "./livesView";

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
  renderActions,
  quickDraw
}) => {
  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const phone = useIsPhone();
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

  const votes =
    ownAnswerHistory(teamStates, playerStates, loggedInUser)[currentQuestion]
      ?.votes ?? {};
  return (
    <div className="question-details">
      <ClassicHeader
        currentQuestion={currentQuestion}
        totalQuestions={totalQuestions}
        category={classicQuestion.category}
        playerStates={playerStates}
        teamStates={teamStates}
        user={loggedInUser}
      >
        {!phone && renderActions(false)}
      </ClassicHeader>

      <ScoreLine
        className="score-display"
        teamStates={teamStates}
        playerStates={playerStates}
        user={loggedInUser}
      />

      <ClassicQuestionBox
        question={classicQuestion}
        answerRevealed={answerRevealed}
      />
      <ClassicOptions
        classicQuestion={classicQuestion}
        optionSelected={optionSelected}
        answerRevealed={answerRevealed}
        inputsDisabled={inputsDisabled}
        out={isOut(playerStates, loggedInUser)}
        hintRevealedOptions={hintRevealedOptions}
        votes={teamStates && answerRevealed ? votes : {}}
        profilePictures={profilePictures}
        onSelect={handleSubmit}
      />
      {/* A phone reads the round's buttons after the answers. */}
      {phone && renderActions(false)}
      {answerRevealed && (
        <RevealPanel
          round={currentQuestion}
          playerStates={playerStates}
          profilePictures={profilePictures}
          options={classicQuestion.options}
          team={!!teamStates}
          quickDraw={quickDraw}
        />
      )}
    </div>
  );
};

export default Classic;
