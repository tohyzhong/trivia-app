import React, { useState } from "react";
import { IoIosInformationCircle } from "react-icons/io";
import { useVisibleText } from "../../../hooks/useVisibleText";
import { playClickSound } from "../../../utils/soundManager";
import type { ClassicQuestion } from "../../../types/lobby";
import Explanation from "./Explanation";

/** The question's text, with its explanation once the round is revealed. */
const ClassicQuestionBox: React.FC<{
  question: ClassicQuestion;
  answerRevealed: boolean;
}> = ({ question, answerRevealed }) => {
  const visibleText = useVisibleText();
  // Open over the question it was asked for only.
  const [shownFor, setShownFor] = useState<string | null>(null);
  const handleIconClick = () => {
    playClickSound();
    setShownFor(question.question);
  };

  return (
    <>
      {shownFor === question.question && (
        <Explanation
          setActive={() => setShownFor(null)}
          explanation={question.explanation}
        />
      )}
      <div className="question-question">
        {visibleText(question.question)}
        {answerRevealed && (
          <IoIosInformationCircle
            className="question-explanation-icon"
            title="Show explanation"
            onClick={handleIconClick}
          />
        )}
      </div>
    </>
  );
};

export default ClassicQuestionBox;
