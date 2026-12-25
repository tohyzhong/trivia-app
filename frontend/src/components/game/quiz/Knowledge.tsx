import React from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import type { KnowledgeQuestion } from "../../../types/lobby";
import type { RoundProps } from "./roundProps";
import { useKnowledgeAnswer } from "./useKnowledgeAnswer";
import KnowledgeHeader from "./KnowledgeHeader";
import QuestionImage from "./QuestionImage";
import KnowledgeAnswerInput from "./KnowledgeAnswerInput";
import RevealPanel, { CorrectAnswer } from "./RevealPanel";
import ScoreLine from "./ScoreLine";
import SubmittedAnswer from "./SubmittedAnswer";
import { useIsPhone } from "../../../hooks/useIsPhone";

interface KnowledgeQuestionProps extends RoundProps {
  knowledgeQuestion: KnowledgeQuestion;
  optionSelected: string;
}

/** The closed round: the correct answer, everyone's answers and the score. */
const KnowledgeReveal: React.FC<
  Pick<
    KnowledgeQuestionProps,
    "playerStates" | "teamStates" | "profilePictures" | "quickDraw"
  > & {
    round: number;
    question: KnowledgeQuestion;
    user: string;
    // The round's buttons, where a phone reads them.
    children: React.ReactNode;
  }
> = ({ round, question, profilePictures, children, quickDraw, ...score }) => (
  <>
    {/* Still in sight: the reveal is where it can be reported as broken. */}
    <QuestionImage src={question.question} small />
    <CorrectAnswer
      answer={question.correctOption}
      createdBy={question.createdBy}
    />
    {children}
    <RevealPanel
      round={round}
      playerStates={score.playerStates}
      profilePictures={profilePictures}
      team={!!score.teamStates}
      quickDraw={quickDraw}
    />
    <ScoreLine className="knowledge-score-display" {...score} />
  </>
);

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
  renderActions,
  quickDraw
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

  const actions = () => renderActions(answer.typed !== optionSelected);

  return (
    <div className="knowledge-question-display">
      <div
        className="knowledge-question-details"
        style={{ width: "95%", maxWidth: "95%" }}
      >
        <KnowledgeHeader
          currentQuestion={currentQuestion}
          totalQuestions={totalQuestions}
          answerRevealed={answerRevealed}
          playerStates={playerStates}
          teamStates={teamStates}
          user={loggedInUser}
        >
          {!phone && actions()}
        </KnowledgeHeader>

        {answerRevealed ? (
          <KnowledgeReveal
            round={currentQuestion}
            question={knowledgeQuestion}
            playerStates={playerStates}
            teamStates={teamStates}
            profilePictures={profilePictures}
            user={loggedInUser}
            quickDraw={quickDraw}
          >
            {phone && actions()}
          </KnowledgeReveal>
        ) : (
          <>
            <QuestionImage src={knowledgeQuestion.question} />
            <KnowledgeAnswerInput
              placeholder={answer.placeholder}
              value={inputsDisabled ? optionSelected : answer.answerInput}
              onChange={answer.setAnswerInput}
              onSubmit={answer.sendAnswer}
              disabled={inputsDisabled}
              canConfirm={answer.canConfirm}
            />
            <SubmittedAnswer
              answer={optionSelected}
              teamStates={teamStates}
              playerStates={playerStates}
              user={loggedInUser}
            />
            {phone && actions()}
          </>
        )}
      </div>
    </div>
  );
};

export default Knowledge;
