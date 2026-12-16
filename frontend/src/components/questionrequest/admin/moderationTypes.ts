import type { ClassicQuestion, KnowledgeQuestion } from "../questionTypes";
import type { useQuestionQueue } from "./useQuestionQueue";

export type Queue = ReturnType<
  typeof useQuestionQueue<ClassicQuestion, KnowledgeQuestion>
>;

export type Toast = (errorMessage: string, success?: boolean) => unknown;
