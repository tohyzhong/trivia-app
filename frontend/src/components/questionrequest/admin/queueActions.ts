import { api, failureOf } from "../../../utils/api";
import { inPlay, type Question } from "../questionTypes";
import type { Queue, Toast } from "./moderationTypes";
import type { useRemovals } from "./useRemovals";

interface Deciding {
  queue: Queue;
  removals: ReturnType<typeof useRemovals>;
  toast: Toast;
}

/**
 * The queue's actions besides approving: rejecting a waiting question, deleting a reported one that
 * is already in play, and keeping a reported one, which settles its reports.
 */
export const queueActions = ({ queue, removals, toast }: Deciding) => ({
  onReject: (questionId: string) =>
    removals.setReasonFor({ action: "reject", id: questionId }),

  onDelete: (question: Question) =>
    removals.setReasonFor({ action: "delete", id: question._id, question }),

  onKeep: async (question: Question) => {
    const { _id: questionId, type } = question;
    await queue.runOn(questionId, async () => {
      try {
        await api(`/api/question-reports/keep-${type}/${questionId}`, {
          method: "PUT",
          fallback: "Failed to keep the question."
        });

        // A question in play was listed only for its reports; a waiting one still waits.
        if (inPlay(question)) {
          queue.removeQuestion(
            questionId,
            type === "classic" ? "Classic" : "Knowledge"
          );
        } else {
          const settle = <T extends Question>(list: T[]) =>
            list.map((q) =>
              q._id === questionId
                ? { ...q, reportCount: undefined, reportReasons: undefined }
                : q
            );
          if (type === "classic") queue.setClassicQuestions(settle);
          else queue.setKnowledgeQuestions(settle);
        }
        toast("Question kept.", true);
      } catch (error) {
        toast(failureOf(error, "Failed to keep the question."));
      }
    });
  }
});
