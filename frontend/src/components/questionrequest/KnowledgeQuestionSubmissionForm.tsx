import React, { useState } from "react";
import { useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import { RootState } from "../../redux/store";
import SubmissionShell from "./SubmissionShell";
import { difficultyError, useSubmitQuestion } from "./submissionForm";
import { useBusy } from "../../hooks/useBusy";
import ActionButton from "../ActionButton";
import QuestionPictureField from "../picture/QuestionPictureField";
import { useQuestionPicture } from "../picture/useQuestionPicture";
import RightsFields from "../picture/RightsFields";
import { useRightsClaim } from "../picture/useRightsClaim";
import type { RightsClaim } from "./questionTypes";

const KnowledgeQuestionSubmissionForm: React.FC = () => {
  const picture = useQuestionPicture();
  const rights = useRightsClaim();
  const [query] = useSearchParams();
  // A trending name arrives in the address; read once, then it is the field's own text.
  const [answer, setAnswer] = useState(() => query.get("answer") ?? "");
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

  const send = async (photo: ImageBitmap, claim: RightsClaim) => {
    setProblem(null);
    const question = await picture.upload(photo);
    if (!question) return;
    // The answers are compared exactly when played, so stray spaces must not be saved.
    const accepted = await submit(null, {
      question,
      answer: answer.trim(),
      difficulty: Number(difficulty),
      createdBy: username,
      rights: claim
    });
    if (!accepted) return;
    picture.clear();
    rights.clear();
    setAnswer("");
    setDifficulty("1");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const invalid = validateForm();
    // Checked even when something else is wrong, so every problem shows at once.
    const claim = rights.check();
    if (invalid) await submit(invalid, null);
    else if (claim)
      await uploading.run(() => send(picture.chosen!.photo, claim));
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
        <RightsFields rights={rights} />
        <ActionButton type="submit" variant="success" busy={sending}>
          {sending ? "Submitting..." : "Submit Question"}
        </ActionButton>
      </form>
    </SubmissionShell>
  );
};

export default KnowledgeQuestionSubmissionForm;
