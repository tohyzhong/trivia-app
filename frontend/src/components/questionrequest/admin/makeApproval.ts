import { api, failureOf } from "../../../utils/api";
import { difficultyError } from "../submissionForm";
import { OTHER } from "./CategorySelect";
import { listedCategory } from "./listedCategory";
import type { Question } from "../questionTypes";
import type { Queue, Toast } from "./moderationTypes";
import { without, type useGridInputs } from "./useGridInputs";
import { validateEdit } from "./validateEdit";

// The box holds text; an emptied box is not a number (Number("") would read as 0).
const difficultyOf = (typed: string | undefined, saved: unknown) => {
  if (typed === undefined) return Number(saved);
  return typed.trim() === "" ? NaN : Number(typed);
};

interface Approving {
  currentMode: string;
  queue: Queue;
  inputs: ReturnType<typeof useGridInputs>;
  closeDetailOf: (questionId: string) => void;
  toast: Toast;
  /** Takes over an approval refused because the question had changed; false for any other failure. */
  onRefused: (error: unknown, question: Question) => boolean;
}

export const makeApproval = ({
  currentMode,
  queue,
  inputs,
  closeDetailOf,
  toast,
  onRefused
}: Approving) => {
  const { classicQuestions, knowledgeQuestions, categories } = queue;

  const sendApproval = async (questionId: string, categoryToUse: string) => {
    const queued = (
      currentMode === "Classic" ? classicQuestions : knowledgeQuestions
    ).find((q) => q._id === questionId);
    const difficultyToUse = difficultyOf(
      inputs.editedDifficulties[questionId],
      queued?.difficulty
    );
    // A wrong difficulty is fixed in the grid's own box; anything else needs the editor.
    const difficultyProblem = difficultyError(String(difficultyToUse));
    if (difficultyProblem) return toast(difficultyProblem);
    const problem = validateEdit(
      queued?.type === "classic" ? "classic" : "knowledge",
      { ...queued, difficulty: difficultyToUse },
      { category: categoryToUse }
    );
    if (problem) return toast(`${problem} Open the question and use Edit.`);

    await queue.runOn(questionId, async () => {
      try {
        await api(
          `/api/questions/approve-${currentMode.toLowerCase()}/${questionId}`,
          {
            method: "PUT",
            body: {
              category: categoryToUse,
              difficulty: difficultyToUse,
              // The stamp of the row the moderator approves.
              __v: queued.__v ?? 0
            },
            fallback: "Failed to approve question. Please try again."
          }
        );

        queue.removeQuestion(questionId);
        closeDetailOf(questionId);
        if (currentMode === "Classic") {
          inputs.setManualCategories((prev) => without(prev, questionId));
          inputs.setSelectedCategories((prev) => without(prev, questionId));
        }

        inputs.setPendingApprovalId(null);
        toast("Question approved successfully!", true);
      } catch (error) {
        if (!onRefused(error, queued))
          toast(
            failureOf(error, "Failed to approve question. Please try again.")
          );
      }
    });
  };

  const handleApprove = async (questionId: string) => {
    if (currentMode !== "Classic") return sendApproval(questionId, null);
    // What the dropdown shows: the moderator's pick, else the question's own listed category.
    const selectedCat =
      inputs.selectedCategories[questionId] ??
      listedCategory(
        categories,
        classicQuestions.find((q) => q._id === questionId)?.category
      );
    if (selectedCat === OTHER) return inputs.setPendingApprovalId(questionId);
    if (!selectedCat?.trim()) return toast("Please select a category.");
    await sendApproval(questionId, selectedCat);
  };

  return { sendApproval, handleApprove };
};
