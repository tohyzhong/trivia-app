import { useCallback, useEffect, useRef, useState } from "react";
import { api, failureOf } from "../../../utils/api";

const LOAD_FAILED = "Failed to load the waiting questions.";

const queuePath = (mode: string, showRejected: boolean) =>
  `/api/questions/fetch-${mode.toLowerCase()}?reported=1${showRejected ? "&screened=1" : ""}`;

interface QueueCount {
  total: number;
  fetched: number;
}

/**
 * The questions a moderator action is running on: one set for every kind of action, because a
 * question is approved, rejected, saved or deleted one at a time. The ref decides at once; the
 * state only draws.
 */
function useQuestionActions() {
  const running = useRef(new Set<string>());
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());

  /** Runs `action` for a question unless another action on it is still running. */
  const runOn = useCallback(
    async (questionId: string, action: () => Promise<void>) => {
      if (running.current.has(questionId)) return;
      running.current.add(questionId);
      setBusyIds(new Set(running.current));
      try {
        await action();
      } finally {
        running.current.delete(questionId);
        setBusyIds(new Set(running.current));
      }
    },
    []
  );

  return { busyIds, runOn };
}

/**
 * The moderation queue of one question type at a time. The server sends it 50 questions at a time
 * and says how many are waiting in all: what is still waiting is what the moderator has not yet
 * cleared, and once every loaded question is cleared the next ones are loaded. Those the screen
 * rejected are left out, by the server, unless `showRejected`.
 */
export function useQuestionQueue<
  C extends { _id: string },
  K extends { _id: string }
>(mode: string, showRejected: boolean) {
  const [classicQuestions, setClassicQuestions] = useState<C[]>([]);
  const [knowledgeQuestions, setKnowledgeQuestions] = useState<K[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [counts, setCounts] = useState<Record<string, QueueCount>>({});
  const [reloadKey, setReloadKey] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { busyIds, runOn } = useQuestionActions();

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
        }>(queuePath(mode, showRejected), { fallback: LOAD_FAILED });
        if (stale) return;
        const fetched = data.questions.length;
        const total = data.total ?? fetched;
        setCounts((prev) => ({ ...prev, [mode]: { total, fetched } }));
        if (mode === "Classic") {
          setClassicQuestions(data.questions as C[]);
          setCategories(data.categories.filter((cat) => cat !== "Community"));
        } else setKnowledgeQuestions(data.questions as K[]);
      } catch (error) {
        if (!stale) setLoadError(failureOf(error, LOAD_FAILED));
      } finally {
        if (!stale) setIsLoading(false);
      }
    };

    fetchData();
    return () => {
      stale = true;
    };
  }, [mode, showRejected, reloadKey]);

  const listLength =
    mode === "Classic" ? classicQuestions.length : knowledgeQuestions.length;
  const count = counts[mode];
  const waitingTotal = count
    ? Math.max(0, count.total - (count.fetched - listLength))
    : 0;

  // Once every loaded question is cleared, the next ones are loaded. This reads the state as it is
  // now, not as it was when a moderator clicked: several actions can finish in any order.
  const needsNextPage =
    Boolean(count?.fetched) && listLength === 0 && waitingTotal > 0;
  // Latch: `count` is a new object per loaded page, so this identity check stops the update repeating.
  const [clearedPage, setClearedPage] = useState<QueueCount>();
  if (needsNextPage && !isLoading && !loadError && clearedPage !== count) {
    setClearedPage(count);
    setReloadKey((key) => key + 1);
  }

  /** Takes a question out of the loaded list. */
  const removeQuestion = (questionId: string, type: string = mode) => {
    const keep = (q: { _id: string }) => q._id !== questionId;
    if (type === "Classic") setClassicQuestions((prev) => prev.filter(keep));
    else setKnowledgeQuestions((prev) => prev.filter(keep));
  };

  return {
    classicQuestions,
    setClassicQuestions,
    knowledgeQuestions,
    setKnowledgeQuestions,
    removeQuestion,
    setCategories,
    busyIds,
    runOn,
    categories,
    isLoading,
    loadError,
    retry: () => setReloadKey((key) => key + 1),
    waitingTotal
  };
}
