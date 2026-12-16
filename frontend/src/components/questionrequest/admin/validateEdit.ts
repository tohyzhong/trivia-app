import { difficultyError, isWholeNumber } from "../submissionForm";
import type { ClassicQuestion, KnowledgeQuestion } from "../questionTypes";

export const CLASSIC_OPTIONS = 4;

// A contributed question starts with "[Contributed by name]": shown to the moderator, not editable text.
export const CONTRIBUTOR_PREFIX = /^\[Contributed by [^\]]+\]\s*/;

interface EditContext {
  /** The category chosen for a classic question. */
  category?: string;
}

const knowledgeProblem = (data: Partial<KnowledgeQuestion>) => {
  if (!String(data.correctOption ?? "").trim())
    return "Correct answer is required.";
  return difficultyError(String(data.difficulty));
};

const optionsProblem = (options?: string[]) =>
  options?.length !== CLASSIC_OPTIONS || options.some((o) => !o.trim())
    ? "Every option needs text."
    : null;

const correctOptionProblem = (correctOption?: number) => {
  if (!Number.isFinite(correctOption)) return "Please select a correct option.";
  return isWholeNumber(String(correctOption), 1, CLASSIC_OPTIONS)
    ? null
    : `Correct option must be a whole number between 1 and ${CLASSIC_OPTIONS}.`;
};

const classicProblem = (
  data: Partial<ClassicQuestion>,
  { category }: EditContext
) => {
  if (!category) return "Please select a category.";
  if (!data.explanation?.trim())
    return "Explanation is required for classic questions.";
  return (
    optionsProblem(data.options) ??
    correctOptionProblem(data.correctOption) ??
    difficultyError(String(data.difficulty))
  );
};

/**
 * What is wrong with a question a moderator is about to save or approve, or null when nothing is.
 * Names the first problem, in the order the editor shows its fields. Pure: no state, no requests.
 */
export function validateEdit(
  mode: "classic" | "knowledge",
  data: Partial<ClassicQuestion> | Partial<KnowledgeQuestion>,
  context: EditContext
): string | null {
  // The text of the question itself: a contributor's tag alone is no question.
  if (!data.question?.replace(CONTRIBUTOR_PREFIX, "").trim())
    return "Question is required.";
  return mode === "knowledge"
    ? knowledgeProblem(data as Partial<KnowledgeQuestion>)
    : classicProblem(data as Partial<ClassicQuestion>, context);
}
