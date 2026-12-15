import React, { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import defaultAvatar from "../../../assets/default-avatar.jpg";
import { resetHintRevealed } from "../../../redux/lobbySlice";
import { playClickSound } from "../../../utils/soundManager";
import { IoIosInformationCircle } from "react-icons/io";
import AnswerCombobox from "./AnswerCombobox";
import Explanation from "./Explanation";
import type { OwnSelection } from "./QuizDisplay";
import { useReportError } from "../../../hooks/useReportError";
import { submitAnswer } from "./submitAnswer";

// The answer key is only sent once the round is revealed.
interface KnowledgeQuestion {
  question: string;
  correctOption?: string;
  difficulty: number;
  createdBy?: string;
}

interface KnowledgeQuestionProps {
  lobbyId: string;
  currentQuestion: number;
  totalQuestions: number;
  knowledgeQuestion: KnowledgeQuestion;
  optionSelected: string;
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
  // Lock in / Unlock during the round, Ready during the intermission; `unconfirmed` is text typed but not yet confirmed.
  renderActions: (unconfirmed: boolean) => React.ReactNode;
}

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
  const dispatch = useDispatch();
  const reportError = useReportError();
  const answerHistory = teamStates
    ? teamStates["teamAnswerHistory"]
    : playerStates[loggedInUser]?.answerHistory || [];

  const [answerInput, setAnswerInput] = useState<string>(optionSelected);

  // Sending Answer
  // The server stores the typed answer trimmed, so the comparisons use the trimmed text.
  const typed = answerInput.trim();
  const handleSendAnswer = async () => {
    if (inputsDisabled || optionSelected === typed || typed === "") {
      return;
    }

    await submitAnswer(
      lobbyId,
      currentQuestion,
      answerInput,
      onOwnSelection
    ).catch(reportError);
  };

  // A new round starts with the typed answer the server holds for it (none), and no hint.
  useEffect(() => {
    dispatch(resetHintRevealed());
    setPlaceholder("Meme Name");
    setAnswerInput(optionSelected);
  }, [currentQuestion]);

  // Hint revelation
  const [placeholder, setPlaceholder] = useState<string>("Meme Name");
  const hint = useSelector((state: RootState) => state.lobby.hintRevealed);
  useEffect(() => {
    if (typeof hint === "string" && hint?.length !== 0 && !inputsDisabled) {
      setPlaceholder(hint + "...");
      setAnswerInput(String(hint));
    }
  }, [hint]);

  // Answer popup (for long answers)
  const [showAnswer, setShowAnswer] = useState<boolean>(false);
  const handleIconClick = () => {
    playClickSound();
    setShowAnswer(true);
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

  return (
    <div className="knowledge-question-display">
      {showAnswer && (
        <Explanation
          setActive={setShowAnswer}
          explanation={
            (knowledgeQuestion.createdBy
              ? `[Contributed by: ${knowledgeQuestion.createdBy}]  \n`
              : "") + knowledgeQuestion.correctOption
          }
        />
      )}

      {answerRevealed && (
        <div className="players-display">
          {Object.entries(playerStates).map(([username, state]) => (
            <div className="player-display-item" key={username}>
              <img src={profilePictures[username] || defaultAvatar} />
              {answerRevealed && (
                <div
                  className="speech-bubble"
                  style={
                    {
                      "--bg-color":
                        state.answerHistory?.[currentQuestion] === "correct"
                          ? "#088b3fff"
                          : "#ff4d4dff",
                      color: "white"
                    } as React.CSSProperties
                  }
                >
                  {state.selectedOption === ""
                    ? "(no answer)"
                    : state.selectedOption}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div
        className="knowledge-question-details"
        style={!answerRevealed ? { width: "95%", maxWidth: "95%" } : {}}
      >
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
            <p style={{ width: "100%" }}>
              Question {currentQuestion} / {totalQuestions}
            </p>
            <div className="answer-history-bar" style={{ paddingLeft: "23px" }}>
              {renderAnswerHistory()}
            </div>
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
                  onClick={handleIconClick}
                />
                <h4>{knowledgeQuestion.correctOption}</h4>
              </>
            ) : (
              <p>?</p>
            )}
          </div>
          <div className="advance-lobby-button-container">
            {renderActions(typed !== optionSelected)}
          </div>
        </div>

        <div className="knowledge-question-image">
          <img src={knowledgeQuestion.question} />
        </div>

        <div className="knowledge-question-input">
          <AnswerCombobox
            label="Your answer"
            className={
              answerRevealed
                ? playerStates[loggedInUser]?.answerHistory?.[
                    currentQuestion
                  ] === "correct"
                  ? "answer-correct"
                  : "answer-wrong"
                : ""
            }
            placeholder={placeholder}
            value={inputsDisabled ? optionSelected : answerInput}
            onChange={setAnswerInput}
            onSubmit={handleSendAnswer}
            disabled={inputsDisabled}
          />

          <button
            className={`confirm-button ${inputsDisabled || optionSelected === typed || typed === "" ? "disabled" : ""}`}
            onClick={handleSendAnswer}
          >
            Confirm
          </button>
        </div>

        <p className="submitted-answer-display">Submitted: {optionSelected}</p>

        <p className="knowledge-score-display">
          {teamStates
            ? `Score: ${teamStates["teamScore"] ?? 0} \
        (+${teamStates["teamCorrectScore"] ?? 0} (Correct Score) \
        +${teamStates["teamStreakBonus"] ?? 0} (Streak Bonus))`
            : `Score: ${playerStates[loggedInUser]?.score ?? 0} \
        (+${playerStates[loggedInUser]?.correctScore ?? 0} (Correct Score) \
        +${playerStates[loggedInUser]?.streakBonus ?? 0} (Streak Bonus))`}
        </p>
      </div>
    </div>
  );
};

export default Knowledge;
