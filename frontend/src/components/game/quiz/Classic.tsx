import React, { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { IoIosInformationCircle } from "react-icons/io";
import Explanation from "./Explanation";
import { playClickSound } from "../../../utils/soundManager";
import defaultAvatar from "../../../assets/default-avatar.jpg";
import { resetHintRevealed } from "../../../redux/lobbySlice";
import type { OwnSelection } from "./QuizDisplay";
import { useReportError } from "../../../hooks/useReportError";
import { submitAnswer } from "./submitAnswer";
import { useVisibleText } from "../../../hooks/useVisibleText";

// The answer key and explanation are only sent once the round is revealed.
interface ClassicQuestion {
  question: string;
  options: string[];
  correctOption?: number;
  explanation?: string;
  difficulty: number;
  category: string;
}

interface ClassicQuestionProps {
  lobbyId: string;
  currentQuestion: number;
  totalQuestions: number;
  classicQuestion: ClassicQuestion;
  optionSelected: number;
  onOwnSelection: (selection: OwnSelection) => void;
  inputsDisabled: boolean;
  answerRevealed: boolean;
  playerStates: object;
  teamStates: {
    [key: string]: {
      [key: string]: number | Array<string | { [key: number]: Array<string> }>;
    };
  };
  profilePictures: { [username: string]: string };
  // Lock in / Unlock during the round, Ready during the intermission; a choice is always confirmed.
  renderActions: (unconfirmed: boolean) => React.ReactNode;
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
  const answerHistory = teamStates
    ? teamStates["teamAnswerHistory"]
    : playerStates[loggedInUser]?.answerHistory || [];
  const hintRevealedOptionsCheck = useSelector(
    (state: RootState) => state.lobby.hintRevealed
  );
  const hintRevealedOptions: number[] = Array.isArray(hintRevealedOptionsCheck)
    ? hintRevealedOptionsCheck
    : [];
  const dispatch = useDispatch();
  const reportError = useReportError();

  // A new round starts with no hint revealed.
  useEffect(() => {
    dispatch(resetHintRevealed());
  }, [currentQuestion]);

  // Option submission
  const handleSubmit = async (option) => {
    playClickSound();
    await submitAnswer(lobbyId, currentQuestion, option, onOwnSelection).catch(
      reportError
    );
  };

  // Once revealed the key is correct and a different own pick is wrong; before, the own pick is selected.
  const optionState = (option: number) => {
    if (answerRevealed) {
      if (option === classicQuestion.correctOption) return "correct";
      return option === optionSelected ? "wrong" : "";
    }
    return option === optionSelected ? "selected" : "";
  };

  // Explanation popup
  const [showExplanation, setShowExplanation] = useState<boolean>(false);
  const handleIconClick = () => {
    playClickSound();
    setShowExplanation(true);
  };

  const renderAnswerHistory = () => {
    const recentAnswers = Object.keys(answerHistory)
      .sort((a, b) => parseInt(a) - parseInt(b))
      .slice(-5);

    return recentAnswers.map((questionId) => {
      const status = teamStates
        ? answerHistory[questionId][0]
        : answerHistory[questionId];

      let color = "grey";
      if (status === "correct") color = "green";
      else if (status === "wrong") color = "red";
      return (
        <div key={questionId} className={`answer-history-item ${color}`} />
      );
    });
  };

  const MAX_VISIBLE = 5;
  const renderVoteAvatars = (optionIndex: number) => {
    if (!teamStates || !answerRevealed) return null;

    const voteDetails = answerHistory[currentQuestion]?.[1] ?? {};
    const voters = voteDetails[optionIndex + 1];

    if (!voters) return null;

    const usernames = voters;
    const visibleVoters = usernames.slice(0, MAX_VISIBLE);
    const extraCount = usernames.length - MAX_VISIBLE;

    return (
      <div className="vote-avatars">
        {visibleVoters.map((username) => (
          <div className="avatar-wrapper" key={username} title={username}>
            <img
              src={profilePictures[username] || defaultAvatar}
              alt={username}
              className="avatar-img"
            />
          </div>
        ))}

        {extraCount > 0 && (
          <div
            className="avatar-wrapper extra-voters"
            title={usernames.slice(MAX_VISIBLE).join(", ")}
          >
            +{extraCount} more
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="question-details">
      {showExplanation && (
        <Explanation
          setActive={setShowExplanation}
          explanation={classicQuestion.explanation}
        />
      )}
      <div className="question-header-details">
        <div className="question-number-container">
          <p>
            Question {currentQuestion} / {totalQuestions}
          </p>
          <div className="answer-history-bar">{renderAnswerHistory()}</div>
        </div>

        {renderActions(false)}
        <p>Category: {classicQuestion.category}</p>
      </div>

      <p className="score-display">
        {teamStates
          ? `Score: ${teamStates["teamScore"] ?? 0} \
        (+${teamStates["teamCorrectScore"] ?? 0} (Correct Score) \
        +${teamStates["teamStreakBonus"] ?? 0} (Streak Bonus))`
          : `Score: ${playerStates[loggedInUser]?.score ?? 0} \
        (+${playerStates[loggedInUser]?.correctScore ?? 0} (Correct Score) \
        +${playerStates[loggedInUser]?.streakBonus ?? 0} (Streak Bonus))`}
      </p>

      <div className="question-question">
        {visibleText(classicQuestion.question)}
        {answerRevealed && (
          <IoIosInformationCircle
            className="question-explanation-icon"
            onClick={handleIconClick}
          />
        )}
      </div>
      <div className="question-options-grid">
        {classicQuestion.options.map((option, index) => (
          <div key={index} className="option-container">
            <button
              className={`option option-${index + 1} ${inputsDisabled ? "disabled" : ""} ${
                hintRevealedOptions.includes(index + 1) ? "hint-wrong" : ""
              } ${optionState(index + 1)}`}
              onClick={() => handleSubmit(index + 1)}
              disabled={
                inputsDisabled || hintRevealedOptions.includes(index + 1)
              }
            >
              {visibleText(option)}
            </button>
            {renderVoteAvatars(index)}
          </div>
        ))}
      </div>
    </div>
  );
};

export default Classic;
