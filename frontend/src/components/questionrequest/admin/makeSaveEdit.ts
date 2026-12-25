import { api, failureOf } from "../../../utils/api";
import type { Question, RightsClaim } from "../questionTypes";
import type { Toast } from "./moderationTypes";
import { changeCopies, type Copies } from "./questionCopies";
import { validateEdit } from "./validateEdit";

interface Saving extends Copies {
  toast: Toast;
  /** Takes over a save refused because the question had changed; false for any other failure. */
  onRefused?: (error: unknown, question: Question) => boolean;
  /** The moderator, under whose name the server stores a claim. */
  username: string;
}

// The saved question as the server now holds it, without a reload: its stamp moved on, and a new
// claim is stored under the moderator's name.
const asStored = (
  saved: Question,
  claim: RightsClaim | undefined,
  confirmedBy: string
) =>
  ({
    ...saved,
    __v: saved.__v + 1,
    ...(claim && {
      rights: {
        confirmedBy,
        source: new URL(claim.source).href,
        at: new Date().toISOString()
      }
    })
  }) as Question;

// The words the AI screen read: a save that changes them drops the mark, as the server does.
const screenedWords = (q: Question) =>
  JSON.stringify(
    q.type === "classic"
      ? [q.question, q.options, q.explanation]
      : [q.correctOption]
  );

const merged = <T extends Question>(old: T, saved: Question): T => ({
  ...old,
  ...(saved as T),
  ...(screenedWords(old) !== screenedWords(saved) && { screen: undefined })
});

// Checks an edited question, saves it, and puts the saved version where the moderator sees it.
export const makeSaveEdit = (saving: Saving) => {
  const { queue, panel, toast, username, onRefused } = saving;
  return async (edited: Question, category?: string, claim?: RightsClaim) => {
    const problem = validateEdit(edited.type, edited, { category });
    if (problem) return toast(problem);

    const questionId = edited._id;
    // The stamp is that of the copy the editor opened; a question never changed has none.
    const saved = {
      ...edited,
      ...(edited.type === "classic" && { category }),
      __v: edited.__v ?? 0
    } as Question;
    await queue.runOn(questionId, async () => {
      try {
        await api(`/api/questions/update-${edited.type}/${questionId}`, {
          method: "PUT",
          body: claim ? { ...saved, rights: claim } : saved,
          fallback: "Failed to save."
        });
        const stored = asStored(saved, claim, username);

        // The saved values are now the question's own, so what the grid held for it goes; a save
        // that changed the words the screen read drops its mark, as the server does.
        changeCopies(
          saving,
          questionId,
          (copy) => merged(copy, stored) as Question
        );

        toast("Saved successfully!", true);
        panel.setEditModeQuestionId(null);
        // A category typed under Other is not in the list yet: list it, so the grid shows it.
        if (category)
          queue.setCategories((prev) => [...new Set([...prev, category])]);
      } catch (err) {
        if (!(onRefused && onRefused(err, edited)))
          toast(failureOf(err, "Failed to save."));
      }
    });
  };
};
