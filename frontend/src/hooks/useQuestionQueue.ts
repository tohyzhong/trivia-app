import { useEffect, useState } from "react";
import { api, ApiError } from "../utils/api";

const LOAD_FAILED = "Failed to load the waiting questions.";

interface QueueCount {
  total: number;
  fetched: number;
}

/**
 * The moderation queue of one question type at a time. The server sends it 50 questions at a time
 * and says how many are waiting in all: what is still waiting is what the moderator has not yet
 * cleared, and once every loaded question is cleared the next ones are loaded.
 */
export function useQuestionQueue<
  C extends { _id: string },
  K extends { _id: string }
>(mode: string) {
  const [classicQuestions, setClassicQuestions] = useState<C[]>([]);
  const [knowledgeQuestions, setKnowledgeQuestions] = useState<K[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [counts, setCounts] = useState<Record<string, QueueCount>>({});
  const [reloadKey, setReloadKey] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Fetching questions that are not approved, and categories for admin to select
  useEffect(() => {
    // A superseded run (mode switched, or reloaded) must not touch the state of the newer one.
    let stale = false;
    const fetchData = async () => {
      if (!mode) return;
      setIsLoading(true);
      setLoadError(null);
      try {
        const data = await api<{
          questions: (C | K)[];
          categories: string[];
          total?: number;
        }>(`/api/questions/fetch-${mode.toLowerCase()}`, {
          fallback: LOAD_FAILED
        });
        if (stale) return;
        const fetched = data.questions.length;
        const total = data.total ?? fetched;
        setCounts((prev) => ({ ...prev, [mode]: { total, fetched } }));
        if (mode === "Classic") {
          setClassicQuestions(data.questions as C[]);
          setCategories(
            data.categories.filter((cat: string) => cat !== "Community")
          );
        } else setKnowledgeQuestions(data.questions as K[]);
      } catch (error) {
        if (!stale)
          setLoadError(error instanceof ApiError ? error.message : LOAD_FAILED);
      } finally {
        if (!stale) setIsLoading(false);
      }
    };

    fetchData();
    return () => {
      stale = true;
    };
  }, [mode, reloadKey]);

  const listLength =
    mode === "Classic" ? classicQuestions.length : knowledgeQuestions.length;
  const count = counts[mode];
  const waitingTotal = count
    ? Math.max(0, count.total - (count.fetched - listLength))
    : 0;

  /** Takes a question out of the loaded list; clearing the last loaded one loads the next ones. */
  const removeQuestion = (questionId: string, type: string = mode) => {
    const keep = (q: { _id: string }) => q._id !== questionId;
    if (type === "Classic") setClassicQuestions((prev) => prev.filter(keep));
    else setKnowledgeQuestions((prev) => prev.filter(keep));
    if (type === mode && listLength === 1 && waitingTotal > 1)
      setReloadKey((key) => key + 1);
  };

  return {
    classicQuestions,
    setClassicQuestions,
    knowledgeQuestions,
    setKnowledgeQuestions,
    removeQuestion,
    categories,
    isLoading,
    loadError,
    retry: () => setReloadKey((key) => key + 1),
    waitingTotal
  };
}
