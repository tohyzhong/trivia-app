import { useState } from "react";
import { api, failureOf } from "../../../utils/api";
import type { Question } from "../questionTypes";
import type { Queue, Toast } from "./moderationTypes";
import type { useDetailPanel } from "./useDetailPanel";
import type { useQuestionSearch } from "./useQuestionSearch";

// The popup carries what it asks about: the detail panel may close while it is open.
type ReasonFor =
  | { action: "reject"; id: string; type: string }
  | { action: "delete"; id: string; question: Question };
type Asked =
  { action: "reject"; id: string } | Extract<ReasonFor, { action: "delete" }>;

interface Removing {
  currentMode: string;
  queue: Queue;
  search: ReturnType<typeof useQuestionSearch>;
  panel: ReturnType<typeof useDetailPanel>;
  toast: Toast;
}

/** Rejecting a waiting question and deleting an opened one: both ask for a reason first. */
export const useRemovals = ({
  currentMode,
  queue,
  search,
  panel,
  toast
}: Removing) => {
  // The question a reason is being asked for.
  const [reasonFor, setReason] = useState<ReasonFor | null>(null);
  const setReasonFor = (next: Asked | null) =>
    setReason(
      next?.action === "reject" ? { ...next, type: currentMode } : next
    );
  const { closeDetailOf } = panel;

  const sendDeletion = async (question: Question, reason: string) => {
    const questionId = question._id;
    const mode = question.type === "classic" ? "classic" : "knowledge";

    await queue.runOn(questionId, async () => {
      try {
        await api(`/api/questions/delete-${mode}/${questionId}`, {
          method: "DELETE",
          body: { reason },
          fallback: "Delete failed."
        });

        if (question.approved === undefined || question.approved) {
          search.remove(questionId);
        } else {
          queue.removeQuestion(
            questionId,
            question.type === "classic" ? "Classic" : "Knowledge"
          );
        }

        toast("Deleted successfully!", true);
        closeDetailOf(questionId);
      } catch (err) {
        toast(failureOf(err, "Delete failed."));
      }
    });
  };

  const sendRejection = async (
    questionId: string,
    type: string,
    reason: string
  ) => {
    await queue.runOn(questionId, async () => {
      try {
        await api(`/api/questions/reject-${type.toLowerCase()}/${questionId}`, {
          method: "DELETE",
          body: { reason },
          fallback: "Failed to reject question. Please try again."
        });

        queue.removeQuestion(questionId, type);
        closeDetailOf(questionId);
        toast("Question rejected successfully.", true);
      } catch (error) {
        toast(failureOf(error, "Failed to reject question. Please try again."));
      }
    });
  };

  return { reasonFor, setReasonFor, sendDeletion, sendRejection };
};
