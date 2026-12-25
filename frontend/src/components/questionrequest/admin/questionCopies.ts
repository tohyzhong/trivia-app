import { ApiError } from "../../../utils/api";
import type { Question } from "../questionTypes";
import type { Queue } from "./moderationTypes";
import type { Signal } from "./useCorpusSignals";
import type { useDetailPanel } from "./useDetailPanel";
import { without, type useGridInputs } from "./useGridInputs";
import type { useQuestionSearch } from "./useQuestionSearch";

/** Where the Questions tab holds copies of a question. */
export interface Copies {
  queue: Queue;
  search: ReturnType<typeof useQuestionSearch>;
  panel: ReturnType<typeof useDetailPanel>;
  inputs: ReturnType<typeof useGridInputs>;
}

/**
 * Changes every copy of one question: the queue's row, the search list and the open panel. What
 * was typed or picked for it in the grid was for the old version, so it goes.
 */
export function changeCopies(
  { queue, search, panel, inputs }: Copies,
  id: string,
  change: (copy: Question) => Question
) {
  const changed = <T extends Question>(copy: T) =>
    copy._id === id ? (change(copy) as T) : copy;
  queue.setClassicQuestions((list) => list.map(changed));
  queue.setKnowledgeQuestions((list) => list.map(changed));
  search.update(changed);
  panel.setSelectedQuestion((current) => current && changed(current));
  inputs.setEditedDifficulties((prev) => without(prev, id));
  inputs.setSelectedCategories((prev) => without(prev, id));
}

/**
 * A write refused because the question changed: every copy takes the stored one. False for any
 * other failure.
 */
export function takeStored(
  copies: Copies,
  error: unknown,
  { _id, type }: Question
) {
  const current =
    error instanceof ApiError && error.status === 409
      ? (error.body as { question?: Question })?.question
      : undefined;
  if (!current) return false;
  changeCopies(
    copies,
    _id,
    (copy) => ({ ...copy, ...current, type }) as Question
  );
  return true;
}

/** Gives the copies what an Apply on the signals tab changed. */
export function takeApplied(copies: Copies, signal: Signal) {
  const { type, question, evidence } = signal;
  const version = question.__v ?? 0;
  changeCopies(copies, question._id, (copy) => ({
    ...copy,
    ...(type === "difficulty" && { difficulty: evidence.suggested }),
    // Only a copy of the version the Apply was made on is now one behind. Any other keeps its
    // stamp, and the server refuses a save from it.
    ...((copy.__v ?? 0) === version && { __v: version + 1 })
  }));
}
