import { useState } from "react";
import type { Question } from "../questionTypes";

/** The question whose detail panel is open, and whether it is being edited. */
export const useDetailPanel = () => {
  const [selectedQuestion, setSelectedQuestion] = useState<Question | null>(
    null
  );
  const [editModeQuestionId, setEditModeQuestionId] = useState<string | null>(
    null
  );

  // A panel that closes or changes leaves edit mode with it (its draft is gone too).
  const openOrClose = (question: Question) => {
    setEditModeQuestionId(null);
    setSelectedQuestion((prev) =>
      prev?._id === question._id ? null : question
    );
  };

  /** Opens a question's panel to read, also when it is already the open one. */
  const show = (question: Question) => {
    setEditModeQuestionId(null);
    setSelectedQuestion(question);
  };

  const close = () => {
    setSelectedQuestion(null);
    setEditModeQuestionId(null);
  };

  // After a decision the question is gone: its detail panel must not stay open with Edit/Delete.
  const closeDetailOf = (questionId: string) => {
    setSelectedQuestion((current) =>
      current?._id === questionId ? null : current
    );
    setEditModeQuestionId((current) =>
      current === questionId ? null : current
    );
  };

  return {
    selectedQuestion,
    setSelectedQuestion,
    editModeQuestionId,
    setEditModeQuestionId,
    openOrClose,
    show,
    close,
    closeDetailOf
  };
};
