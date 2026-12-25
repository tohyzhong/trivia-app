import { useCallback, useEffect, useState } from "react";
import { useBusy } from "../../hooks/useBusy";
import { api, type ApiError } from "../../utils/api";
import type { DailyReply } from "./daily";

// The server has no puzzle for this player here: not opened to them, never there, or taken down.
const GONE = [403, 404, 503];

/**
 * The puzzle of `day` ("today" or a date) as the server last answered it. `failed` is why there is
 * none to show, `refused` why the last guess was not counted, and `guessed` is true once a guess
 * made on this screen was.
 */
export function useDailyPuzzle(day: string) {
  const [reply, setReply] = useState<DailyReply | null>(null);
  const [failed, setFailed] = useState<ApiError | null>(null);
  const [refused, setRefused] = useState("");
  const [guessed, setGuessed] = useState(false);
  const { busy, run } = useBusy();

  const load = useCallback(
    () =>
      api<DailyReply>(`/api/daily/${day}`).then(
        (data) => {
          setReply(data);
          setFailed(null);
        },
        (error: ApiError) => setFailed(error)
      ),
    [day]
  );

  useEffect(() => {
    void load();
  }, [load]);

  // By the date of the puzzle on screen: "today" may be another puzzle by now.
  const guess = (date: string, text: string, accepted: () => void) =>
    run(async () => {
      setRefused("");
      try {
        const next = await api<DailyReply>(`/api/daily/${date}/guess`, {
          method: "POST",
          body: { text }
        });
        setReply(next);
        setGuessed(true);
        accepted();
      } catch (error) {
        const { status, message } = error as ApiError;
        // A 403 keeps the puzzle: with no server time, a guest's guess can outlive its day.
        if (status !== 403 && GONE.includes(status))
          return setFailed(error as ApiError);
        setRefused(message);
        // The play moved on somewhere else: show it as it now is.
        if (status === 409) await load();
      }
    });

  return {
    reply,
    failed,
    gone: failed !== null && GONE.includes(failed.status),
    refused,
    guess,
    guessed,
    busy,
    load
  };
}
