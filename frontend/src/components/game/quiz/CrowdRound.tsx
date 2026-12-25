import React from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { useIsPhone } from "../../../hooks/useIsPhone";
import type { CrowdRevealRow, CrowdRuleset } from "../../../types/lobby";
import {
  CROWD_ANSWER_MAX,
  CROWD_HINTS,
  rulesetName
} from "../gamelobby/gameRules";
import CrowdReveal from "./CrowdReveal";
import KnowledgeHeader from "./KnowledgeHeader";
import type { RoundProps } from "./roundProps";
import { useKnowledgeAnswer } from "./useKnowledgeAnswer";
import "../../../styles/crowd.css";

interface CrowdRoundProps extends RoundProps {
  prompt: string;
  ruleset: CrowdRuleset;
  optionSelected: string;
  /** Sent once the round is closed. */
  reveal?: CrowdRevealRow[];
}

// The count shows once the limit is near.
const COUNT_FROM = 80;

/** The typed answer: a plain box, since a list of suggestions would give the prompt's answers away. */
const AnswerBox: React.FC<{
  answer: ReturnType<typeof useKnowledgeAnswer>;
  stored: string;
  disabled: boolean;
}> = ({ answer, stored, disabled }) => {
  const text = disabled ? stored : answer.answerInput;
  const counted = !disabled && text.length >= COUNT_FROM;
  return (
    <>
      <form
        className="knowledge-question-input"
        onSubmit={(event) => {
          event.preventDefault();
          answer.sendAnswer();
        }}
      >
        <div className="input-search">
          <input
            type="text"
            aria-label="Your answer"
            placeholder="Type your answer"
            autoComplete="off"
            maxLength={CROWD_ANSWER_MAX}
            aria-describedby={counted ? "crowd-count" : undefined}
            value={text}
            onChange={(event) => answer.setAnswerInput(event.target.value)}
            disabled={disabled}
          />
        </div>
        <button
          className={
            answer.canConfirm ? "confirm-button" : "confirm-button disabled"
          }
          aria-disabled={!answer.canConfirm}
        >
          Confirm
        </button>
        {!answer.canConfirm && (
          <span className="crowd-not-ready">Not ready</span>
        )}
      </form>
      {counted && (
        <p id="crowd-count" className="crowd-count">
          {`${text.length} / ${CROWD_ANSWER_MAX}`}
        </p>
      )}
      <p className="submitted-answer-display crowd-status" role="status">
        {stored && <span>{`Submitted: ${stored}`}</span>}
        {!disabled && (
          <span>Not locked in yet. You can still change your answer.</span>
        )}
      </p>
    </>
  );
};

/** A round of Rare Hunt or Crowd Match: a prompt, then what everyone answered. */
const CrowdRound: React.FC<CrowdRoundProps> = ({
  prompt,
  ruleset,
  reveal = [],
  renderActions,
  ...round
}) => {
  const user = useSelector((state: RootState) => state.user.username);
  const phone = useIsPhone();
  const answer = useKnowledgeAnswer(round);
  const { optionSelected, answerRevealed, playerStates } = round;
  const own = playerStates[user];
  const actions = renderActions(answer.typed !== optionSelected);
  const score = `Score: ${own?.score ?? 0}`;

  return (
    <div className="knowledge-question-display">
      <div className="knowledge-question-details">
        <KnowledgeHeader
          unit="Prompt"
          currentQuestion={round.currentQuestion}
          totalQuestions={round.totalQuestions}
          answerRevealed={answerRevealed}
          playerStates={playerStates}
          user={user}
        >
          {!phone && actions}
        </KnowledgeHeader>
        <p className="question-question crowd-prompt">{prompt}</p>
        {answerRevealed ? (
          <>
            {phone && actions}
            <CrowdReveal rows={reveal} user={user} />
            <p className="knowledge-score-display">
              {`${score} (+${own?.correctScore ?? 0} ${rulesetName(ruleset)} points)`}
            </p>
          </>
        ) : (
          <>
            <p className="crowd-hint">{CROWD_HINTS[ruleset]}</p>
            <AnswerBox
              answer={answer}
              stored={optionSelected}
              disabled={round.inputsDisabled}
            />
            <p className="knowledge-score-display">{score}</p>
            {phone && actions}
          </>
        )}
      </div>
    </div>
  );
};

export default CrowdRound;
