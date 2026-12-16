import React, { useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import SubmissionShell from "./SubmissionShell";
import {
  difficultyError,
  isWholeNumber,
  useSubmitQuestion
} from "./submissionForm";

interface Draft {
  question: string;
  options: string[];
  correctOption: string;
  explanation: string;
  difficulty: string;
}

const EMPTY_DRAFT: Draft = {
  question: "",
  options: ["", "", "", ""],
  // Number fields hold text, so they can be emptied; they become numbers on submit.
  correctOption: "",
  explanation: "",
  difficulty: "1"
};

const validateForm = ({
  question,
  options,
  correctOption,
  explanation,
  difficulty
}: Draft): string | null => {
  if (!question.trim()) return "Question is required.";
  if (options.some((opt) => !opt.trim())) return "All options must be filled.";
  if (!isWholeNumber(correctOption, 1, 4))
    return "Correct option must be an integer between 1 and 4.";
  if (!explanation.trim()) return "Explanation is required.";
  return difficultyError(difficulty);
};

const AnswerInputs: React.FC<{
  options: string[];
  onOptionChange: (index: number, value: string) => void;
  correctOption: string;
  onCorrectOptionChange: (value: string) => void;
}> = ({ options, onOptionChange, correctOption, onCorrectOptionChange }) => (
  <>
    <label>Options:</label>
    {options.map((option, index) => (
      <div key={index} className="option-input-wrapper">
        <input
          type="text"
          aria-label={`Option ${index + 1}`}
          value={option}
          onChange={(e) => onOptionChange(index, e.target.value)}
          required
        />
      </div>
    ))}
    <label htmlFor="correct-option-input">Correct Option (1-4):</label>
    <input
      id="correct-option-input"
      type="number"
      value={correctOption}
      onChange={(e) => onCorrectOptionChange(e.target.value)}
      required
    />
  </>
);

const ClassicQuestionSubmissionForm: React.FC = () => {
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const { question, options, correctOption, explanation, difficulty } = draft;
  const category = "Community";
  const username = useSelector((state: RootState) => state.user.username);
  const { busy, problem, submit } = useSubmitQuestion("/api/questions/request");

  const change = (fields: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...fields }));

  const handleChangeOption = (index: number, value: string) => {
    const newOptions = [...options];
    newOptions[index] = value;
    change({ options: newOptions });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const accepted = await submit(validateForm(draft), {
      question,
      options,
      correctOption: Number(correctOption),
      explanation,
      category,
      difficulty: Number(difficulty),
      createdBy: username
    });
    if (accepted) setDraft(EMPTY_DRAFT);
  };

  return (
    <SubmissionShell problem={problem}>
      {/* The messages come from validateForm, not from the browser's own bubbles. */}
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="question-input">Question:</label>
        <input
          id="question-input"
          type="text"
          value={question}
          onChange={(e) => change({ question: e.target.value })}
          required
        />
        <AnswerInputs
          options={options}
          onOptionChange={handleChangeOption}
          correctOption={correctOption}
          onCorrectOptionChange={(value) => change({ correctOption: value })}
        />
        <label htmlFor="explanation-textarea">Explanation:</label>
        <textarea
          id="explanation-textarea"
          value={explanation}
          onChange={(e) => change({ explanation: e.target.value })}
          required
        />
        <label htmlFor="difficulty-input">Difficulty (1-5):</label>
        <input
          id="difficulty-input"
          type="number"
          min={1}
          max={5}
          value={difficulty}
          onChange={(e) => change({ difficulty: e.target.value })}
          required
        />
        <button type="submit" aria-disabled={busy}>
          {busy ? "Submitting..." : "Submit Question"}
        </button>
      </form>
    </SubmissionShell>
  );
};

export default ClassicQuestionSubmissionForm;
