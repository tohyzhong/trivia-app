import { useCallback, useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { useLatestTurn } from "../../../hooks/useLatestTurn";
import { setError } from "../../../redux/errorSlice";
import { api, ApiError, failureOf } from "../../../utils/api";

export interface Trend {
  _id: string;
  name: string;
  rank: number;
  /** A question already has this name as its answer. */
  known: boolean;
  /** Absent when no screen has answered for this name yet. */
  screen?: { meme: boolean; safe: boolean; relevance: number; at: string };
}

export type Decision = "dismiss" | "used";

interface Listed {
  trends: Trend[];
  hasMore: boolean;
  /** The server is fetching the ranking. */
  enabled: boolean;
}

const LOAD_FAILED = "Failed to load the trending names.";
const FAILED: Record<Decision, string> = {
  dismiss: "Failed to dismiss the name.",
  used: "Failed to mark the name as used."
};

// The ranking can change between two page reads: a row seen on one is not listed again.
const appended = (shown: Trend[], found: Trend[]) => {
  const ids = new Set(shown.map(({ _id }) => _id));
  return [...shown, ...found.filter(({ _id }) => !ids.has(_id))];
};

/**
 * The trending names, a page at a time, and the two decisions about one. Only the latest request
 * may change the list.
 */
export function useTrends(showKnown: boolean, showUnsafe: boolean) {
  const dispatch = useDispatch();
  const [list, setList] = useState<(Listed & { page: number }) | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const startTurn = useLatestTurn();

  const report = useCallback(
    (errorMessage: string) =>
      dispatch(setError({ errorMessage, success: false })),
    [dispatch]
  );

  // Every page from the first up to `last`: a row decided or newly known shifts the pages, so
  // adding one page to those already read would skip a row.
  const load = useCallback(
    async (last: number) => {
      const isLatest = startTurn();
      try {
        let trends: Trend[] = [];
        let page = 0;
        let found: Listed;
        do {
          found = await api<Listed>(
            `/api/admin/trends?page=${page}&showKnown=${showKnown}&showUnsafe=${showUnsafe}`,
            { fallback: LOAD_FAILED }
          );
          if (!isLatest()) return;
          trends = appended(trends, found.trends);
        } while (found.hasMore && page++ < last);
        setList({ ...found, trends, page: last });
      } catch (error) {
        if (isLatest()) report(failureOf(error, LOAD_FAILED));
      } finally {
        if (isLatest()) setIsLoading(false);
      }
    },
    [showKnown, showUnsafe, startTurn, report]
  );

  // Loading until the reply, so Load more cannot overtake a switch of the filter.
  useEffect(() => {
    const reload = async () => {
      setIsLoading(true);
      await load(0);
    };
    reload();
  }, [load]);

  // A later page or a reload; Load more waits while either is on its way.
  const fetchPage = (page: number) => {
    setIsLoading(true);
    return load(page);
  };

  /** Sends one decision, then reads again as many pages as are shown. */
  const decide = async (decision: Decision, { _id }: Trend) => {
    try {
      await api(`/api/admin/trends/${_id}/${decision}`, {
        method: "POST",
        body: {},
        fallback: FAILED[decision]
      });
    } catch (error) {
      report(failureOf(error, FAILED[decision]));
      // Decided already (409) or gone (404): the list shown is no longer what there is.
      if (!(error instanceof ApiError && [404, 409].includes(error.status)))
        return;
    }
    await fetchPage(list?.page ?? 0);
  };

  return {
    list,
    isLoading,
    loadMore: () => fetchPage((list?.page ?? 0) + 1),
    retry: () => fetchPage(0),
    decide
  };
}
