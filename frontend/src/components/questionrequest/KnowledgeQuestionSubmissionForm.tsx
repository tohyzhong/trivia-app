import React, { useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import SubmissionShell from "./SubmissionShell";
import { difficultyError, useSubmitQuestion } from "./submissionForm";
import { useBusy } from "../../hooks/useBusy";
import ActionButton from "../ActionButton";
import QuestionPictureField from "../picture/QuestionPictureField";
import { useQuestionPicture } from "../picture/useQuestionPicture";

const KnowledgeQuestionSubmissionForm: React.FC = () => {
  const picture = useQuestionPicture();
  const [answer, setAnswer] = useState<string>("");
  // Text, so the field can be emptied; it becomes a number on submit.
  const [difficulty, setDifficulty] = useState("1");
  const username = useSelector((state: RootState) => state.user.username);
  const { busy, problem, setProblem, submit } = useSubmitQuestion(
    "/api/questions/requestknowledge"
  );
  const uploading = useBusy();
  const sending = busy || uploading.busy;

  const validateForm = (): string | null => {
    if (!picture.chosen) return "Choose a picture for the question.";
    if (!answer.trim()) return "Answer is required";
    return difficultyError(difficulty);
  };

  const send = async (photo: ImageBitmap) => {
    setProblem(null);
    const question = await picture.upload(photo);
    if (!question) return;
    // The answers are compared exactly when played, so stray spaces must not be saved.
    const accepted = await submit(null, {
      question,
      answer: answer.trim(),
      difficulty: Number(difficulty),
      createdBy: username
    });
    if (!accepted) return;
    picture.clear();
    setAnswer("");
    setDifficulty("1");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const invalid = validateForm();
    if (invalid) await submit(invalid, null);
    else await uploading.run(() => send(picture.chosen!.photo));
  };

  return (
    <SubmissionShell problem={problem}>
      {/* The messages come from validateForm, not from the browser's own bubbles. */}
      <form onSubmit={handleSubmit} noValidate>
        <QuestionPictureField picture={picture} />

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
        <ActionButton type="submit" variant="success" busy={sending}>
          {sending ? "Submitting..." : "Submit Question"}
        </ActionButton>
      </form>
    </SubmissionShell>
  );
};

export default KnowledgeQuestionSubmissionForm;
