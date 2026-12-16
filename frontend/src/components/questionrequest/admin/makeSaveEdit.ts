import { api, failureOf } from "../../../utils/api";
import type { Question } from "../questionTypes";
import type { Queue, Toast } from "./moderationTypes";
import type { useDetailPanel } from "./useDetailPanel";
import { without, type useGridInputs } from "./useGridInputs";
import type { useQuestionSearch } from "./useQuestionSearch";
import { validateEdit, type SaveContext } from "./validateEdit";

interface Saving {
  queue: Queue;
  search: ReturnType<typeof useQuestionSearch>;
  panel: ReturnType<typeof useDetailPanel>;
  inputs: ReturnType<typeof useGridInputs>;
  toast: Toast;
}

// Checks an edited question, saves it, and puts the saved version where the moderator sees it.
export const makeSaveEdit =
  ({ queue, search, panel, inputs, toast }: Saving) =>
  async (edited: Question, context: SaveContext) => {
    const category = "category" in context ? context.category : undefined;
    const pictureLoads =
      "pictureLoads" in context ? context.pictureLoads : null;
    const problem =
      edited.type === "classic"
        ? validateEdit("classic", edited, { category })
        : validateEdit("knowledge", edited, { pictureLoads });
    if (problem) return toast(problem);

    const questionId = edited._id;
    const saved = (
      edited.type === "classic" ? { ...edited, category } : edited
    ) as Question;
    await queue.runOn(questionId, async () => {
      try {
        await api(`/api/questions/update-${edited.type}/${questionId}`, {
          method: "PUT",
          body: saved,
          fallback: "Failed to save."
        });

        const replace = <T extends Question>(list: T[]) =>
          list.map((q) => (q._id === questionId ? (saved as T) : q));
        if (edited.approved === undefined || edited.approved) {
          search.replace(saved);
        } else if (edited.type === "classic") {
          queue.setClassicQuestions(replace);
        } else {
          queue.setKnowledgeQuestions(replace);
        }
        panel.setSelectedQuestion((current) =>
          current?._id === questionId ? saved : current
        );

        toast("Saved successfully!", true);
        panel.setEditModeQuestionId(null);
        // The saved values are now the question's own: what was typed or picked in the grid earlier is stale.
        inputs.setEditedDifficulties((prev) => without(prev, questionId));
        inputs.setSelectedCategories((prev) => without(prev, questionId));
        // A category typed under Other is not in the list yet: list it, so the grid shows it.
        if (category)
          queue.setCategories((prev) => [...new Set([...prev, category])]);
      } catch (err) {
        toast(failureOf(err, "Failed to save."));
      }
    });
  };
