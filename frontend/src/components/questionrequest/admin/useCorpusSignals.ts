import { useCallback, useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { useLatestTurn } from "../../../hooks/useLatestTurn";
import { setError } from "../../../redux/errorSlice";
import { api, ApiError, failureOf } from "../../../utils/api";
import type { Question } from "../questionTypes";

export type SignalType = "difficulty" | "alias" | "answer-key" | "unplayed";
export type Format = Question["type"];
export type Verb = "apply" | "dismiss";

export interface Signal {
  key: string;
  type: SignalType;
  format: Format;
  question: Question;
  evidence: {
    answered: number;
    /** Null for a question nobody has answered. */
    correctRate: number | null;
    picks?: Record<string, number>;
    topAnswers: { sample: string; count: number; nearMiss: boolean }[];
    reports: number;
    lastShownAt?: string;
    label?: number;
    suggested?: number;
    rank?: number;
    of?: number;
    /** The spelling is another question's answer, so it cannot be accepted. */
    knownName?: boolean;
  };
}

interface Listed {
  signals: Signal[];
  hasMore: boolean;
}

/** One row: a question and what is suggested for it. */
export const rowId = ({ question, key }: Signal) => `${question._id} ${key}`;

// The list re-sorts as matches are played, so a later page can repeat a row already shown.
const appended = (shown: Signal[], found: Signal[]) => {
  const ids = new Set(shown.map(rowId));
  return [...shown, ...found.filter((signal) => !ids.has(rowId(signal)))];
};

const LOAD_FAILED = "Failed to load the suggestions.";
const FAILED: Record<Verb, string> = {
  apply: "Failed to apply the suggestion.",
  dismiss: "Failed to dismiss the suggestion."
};

/**
 * The signals of one type among one format's questions, a page at a time, and the two things an
 * admin does with one. Only the latest request may change the list. A new `applied` lists again;
 * `onApplied` hears of this list's own Apply.
 */
export function useCorpusSignals(
  type: SignalType,
  format: Format,
  applied: number,
  onApplied: (signal: Signal) => void
) {
  const dispatch = useDispatch();
  const [list, setList] = useState<(Listed & { page: number }) | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const startTurn = useLatestTurn();

  const report = useCallback(
    (errorMessage: string) =>
      dispatch(setError({ errorMessage, success: false })),
    [dispatch]
  );

  const load = useCallback(
    async (page: number) => {
      const isLatest = startTurn();
      try {
        const found = await api<Listed>(
          `/api/admin/corpus/signals?type=${type}&format=${format}&page=${page}`,
          { fallback: LOAD_FAILED }
        );
        if (!isLatest()) return;
        setList((shown) => ({
          signals: page
            ? appended(shown?.signals ?? [], found.signals)
            : found.signals,
          hasMore: found.hasMore,
          page
        }));
      } catch (error) {
        if (isLatest()) report(failureOf(error, LOAD_FAILED));
      } finally {
        if (isLatest()) setIsLoading(false);
      }
    },
    [type, format, startTurn, report]
  );

  // Loading until the reply, so Load more cannot overtake a reload.
  useEffect(() => {
    const reload = async () => {
      setIsLoading(true);
      await load(0);
    };
    reload();
  }, [load, applied]);

  // A later page or a reload; Load more waits while either is on its way.
  const fetchPage = (page: number) => {
    setIsLoading(true);
    return load(page);
  };

  /**
   * Sends one Apply or Dismiss, then lists from the first page what is left: pages loaded with
   * Load more are not kept. An Apply changes what the other lists show, so it goes to
   * `onApplied`, which has every list load again.
   */
  const act = async (verb: Verb, signal: Signal) => {
    const { question, key } = signal;
    try {
      await api(`/api/admin/corpus/${verb}`, {
        method: "POST",
        body: { questionId: question._id, format, key },
        fallback: FAILED[verb]
      });
    } catch (error) {
      report(failureOf(error, FAILED[verb]));
      // Out of date (409) or gone (404): the list shown is no longer what there is.
      const moved =
        error instanceof ApiError && [404, 409].includes(error.status);
      if (moved) await fetchPage(0);
      return;
    }
    if (verb === "apply") return onApplied(signal);
    await fetchPage(0);
  };

  return {
    signals: list?.signals,
    hasMore: list?.hasMore ?? false,
    isLoading,
    loadMore: () => fetchPage((list?.page ?? 0) + 1),
    act
  };
}
