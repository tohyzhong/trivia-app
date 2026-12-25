import { useCallback, useEffect, useState } from "react";
import { useBusy } from "../../hooks/useBusy";
import { api, type ApiError } from "../../utils/api";
import type { DailyReply } from "./daily";

export interface ArchiveRow {
  date: string;
  number: number;
  /** Null for a day with no guess. */
  status: DailyReply["status"] | null;
  guesses: number;
}

interface ArchivePage {
  puzzles: ArchiveRow[];
  /** Asks for the days before this one; null when there are none. */
  before: string | null;
}

// A day with no puzzle has no row, and nothing to report.
const NO_PUZZLE = [404, 503];

/** Today's row: undefined until the server has answered, null when there is none to show. */
function useTodayRow() {
  const [today, setToday] = useState<ArchiveRow | null>();
  const [failed, setFailed] = useState<ApiError | null>(null);

  const load = useCallback(
    () =>
      api<DailyReply>("/api/daily/today").then(
        ({ date, number, status, guesses }) => {
          setFailed(null);
          setToday({
            date,
            number,
            status: guesses.length ? status : null,
            guesses: guesses.length
          });
        },
        (error: ApiError) => {
          setToday(null);
          if (!NO_PUZZLE.includes(error.status)) setFailed(error);
        }
      ),
    []
  );

  useEffect(() => {
    void load();
  }, [load]);

  return { today, todayFailed: failed, retryToday: load };
}

/** The past puzzles, newest first, a page at a time, and today's. */
export function useDailyArchive() {
  const [past, setPast] = useState<ArchiveRow[] | null>(null);
  const [before, setBefore] = useState<string | null>(null);
  const [failed, setFailed] = useState<ApiError | null>(null);
  const { busy, run } = useBusy();
  const todayRow = useTodayRow();

  const load = useCallback(
    (from: string | null = null) =>
      api<ArchivePage>(
        `/api/daily/archive${from ? `?before=${from}` : ""}`
      ).then(
        (page) => {
          setPast((shown) =>
            from ? [...(shown ?? []), ...page.puzzles] : page.puzzles
          );
          setBefore(page.before);
          setFailed(null);
        },
        (error: ApiError) => setFailed(error)
      ),
    []
  );

  useEffect(() => {
    void load();
  }, [load]);

  return {
    ...todayRow,
    past,
    failed,
    busy,
    retry: () => load(),
    older: before ? () => run(() => load(before)) : null
  };
}
