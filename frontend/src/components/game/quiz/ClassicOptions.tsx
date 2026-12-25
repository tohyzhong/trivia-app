import React from "react";
import type { ClassicQuestion } from "../../../types/lobby";
import { useVisibleText } from "../../../hooks/useVisibleText";
import VoteAvatars from "./VoteAvatars";

interface ClassicOptionsProps {
  classicQuestion: ClassicQuestion;
  optionSelected: number;
  answerRevealed: boolean;
  inputsDisabled: boolean;
  // The player is out of a Last Meme Standing match and only watches.
  out: boolean;
  hintRevealedOptions: number[];
  // Who voted for which option; empty outside a revealed team round.
  votes: Record<number, string[]>;
  profilePictures: { [username: string]: string };
  onSelect: (option: number) => void;
}

/** The options of a classic question, each with the teammates who voted for it. */
const ClassicOptions: React.FC<ClassicOptionsProps> = ({
  classicQuestion,
  optionSelected,
  answerRevealed,
  inputsDisabled,
  out,
  hintRevealedOptions,
  votes,
  profilePictures,
  onSelect
}) => {
  const visibleText = useVisibleText();

  // Once revealed the key is correct and a different own pick is wrong; before, the own pick is selected.
  const optionState = (option: number) => {
    if (answerRevealed) {
      if (option === classicQuestion.correctOption) return "correct";
      return option === optionSelected ? "wrong" : "";
    }
    return option === optionSelected ? "selected" : "";
  };

  return (
    <div className="question-options-grid">
      {classicQuestion.options.map((option, index) => (
        <div key={index} className="option-container">
          <button
            className={`option option-${index + 1} ${inputsDisabled ? "disabled" : ""} ${out ? "option-out" : ""} ${
              hintRevealedOptions.includes(index + 1) ? "hint-wrong" : ""
            } ${optionState(index + 1)}`}
            onClick={() => onSelect(index + 1)}
            disabled={inputsDisabled || hintRevealedOptions.includes(index + 1)}
          >
            {visibleText(option)}
          </button>
          {votes[index + 1] && (
            <VoteAvatars
              voters={votes[index + 1]}
              profilePictures={profilePictures}
            />
          )}
        </div>
      ))}
    </div>
  );
};

export default ClassicOptions;
