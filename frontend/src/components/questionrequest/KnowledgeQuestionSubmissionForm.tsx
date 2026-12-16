import React, { useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import SubmissionShell from "./SubmissionShell";
import { difficultyError, useSubmitQuestion } from "./submissionForm";
import { useImageProbe } from "../../hooks/useImageProbe";

const KnowledgeQuestionSubmissionForm: React.FC = () => {
  const [question, setQuestion] = useState<string>("");
  const [answer, setAnswer] = useState<string>("");
  // Text, so the field can be emptied; it becomes a number on submit.
  const [difficulty, setDifficulty] = useState("1");
  const isValidImage = useImageProbe(question);
  const username = useSelector((state: RootState) => state.user.username);
  const { busy, problem, submit } = useSubmitQuestion(
    "/api/questions/requestknowledge"
  );

  const validateForm = (): string | null => {
    if (!question.trim()) return "Question is required.";
    // The picture is checked a moment after typing: until then it is not wrong, just unknown.
    if (isValidImage === null) return "Wait for the image preview to load.";
    if (!isValidImage) return "Please provide a valid image URL";
    if (!answer.trim()) return "Answer is required";
    return difficultyError(difficulty);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    // The answers are compared exactly when played, so stray spaces must not be saved.
    const accepted = await submit(validateForm(), {
      question: question.trim(),
      answer: answer.trim(),
      difficulty: Number(difficulty),
      createdBy: username
    });
    if (!accepted) return;
    setQuestion("");
    setAnswer("");
    setDifficulty("1");
  };

  return (
    <SubmissionShell problem={problem}>
      {/* The messages come from validateForm, not from the browser's own bubbles. */}
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="question-input">Question: (Image URL)</label>
        <input
          id="question-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          required
        />
        {question.trim() && isValidImage ? (
          <div className="image-preview">
            <img
              src={question.trim()}
              alt="Preview"
              style={{ maxWidth: "300px", marginTop: "10px" }}
            />
          </div>
        ) : question.trim() && isValidImage === false ? (
          <p role="alert" style={{ color: "red" }}>
            ⚠️ Could not load image from provided URL.
          </p>
        ) : null}

        <label htmlFor="answer-input">Answer:</label>
        <input
          id="answer-input"
          type="text"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          required
        />
        <label htmlFor="difficulty-input">Difficulty (1-5):</label>
        <input
          id="difficulty-input"
          type="number"
          min={1}
          max={5}
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
          required
        />
        <button type="submit" aria-disabled={busy}>
          {busy ? "Submitting..." : "Submit Question"}
        </button>
      </form>
    </SubmissionShell>
  );
};

export default KnowledgeQuestionSubmissionForm;
