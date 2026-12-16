import React from "react";
import type { KnowledgeQuestion } from "../../../types/lobby";
import Explanation from "./Explanation";

interface AnswerPopupProps {
  question: KnowledgeQuestion;
  setActive: React.Dispatch<React.SetStateAction<boolean>>;
}

/** The correct answer in full, with its contributor, for answers too long for the header. */
const AnswerPopup: React.FC<AnswerPopupProps> = ({ question, setActive }) => (
  <Explanation
    setActive={setActive}
    explanation={
      (question.createdBy
        ? `[Contributed by: ${question.createdBy}]  \n`
        : "") + question.correctOption
    }
  />
);

export default AnswerPopup;
