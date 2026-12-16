import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../redux/errorSlice";
import { api } from "../../utils/api";

export interface MatchDetails {
  type: string;
  state: string;
  totalPlayed: number;
  correctNumber: number;
  // The server sends the date as an ISO string; it can be missing in old entries.
  date: string | null;
  difficulty: number;
  categoryStats: { [category: string]: { correct: number; total: number } };
  answerHistory: { [question: number]: string }; // "correct", "wrong" or "missing"
  playerScoreSummary: {
    [username: string]: { correct: number; score: number };
  };
  color: string; // solo / rank (1st 2nd 3rd 4th...)
  teamScore: number;
  // Per question: the team's result, then the vote detail.
  teamAnswerHistory: { [question: number]: [string, ...unknown[]] };
}

// Entries saved by older versions of the game lack some of these fields, or hold null.
const DEFAULTS = {
  type: "",
  state: "",
  totalPlayed: 0,
  correctNumber: 0,
  categoryStats: {},
  answerHistory: {},
  playerScoreSummary: {},
  color: "",
  teamScore: 0,
  teamAnswerHistory: {}
};

const withDefaults = (raw: Partial<MatchDetails> | null): MatchDetails => {
  const entry = raw ?? {};
  const filled = Object.fromEntries(
    Object.entries(DEFAULTS).map(([key, fallback]) => [
      key,
      entry[key] ?? fallback
    ])
  );
  return { ...entry, ...filled } as MatchDetails;
};

export const useMatchHistory = (username: string | undefined) => {
  const dispatch = useDispatch();
  // Loading state
  const [loading, setLoading] = useState<boolean>(true);
  const [failed, setFailed] = useState(false);
  const [matchHistory, setMatchHistory] = useState<MatchDetails[]>([]);

  useEffect(() => {
    if (!username) return;
    // A slower reply for an earlier player is dropped.
    let stale = false;
    const getMatchHistory = async () => {
      try {
        const data = await api<{ matchHistory?: unknown }>(
          `/api/profile/matchhistory/${username}`
        );
        if (stale) return;

        if (!Array.isArray(data?.matchHistory)) {
          setMatchHistory([]);
          setFailed(true);
          dispatch(
            setError({
              errorMessage: "The match history could not be read.",
              success: false
            })
          );
        } else {
          setMatchHistory(data.matchHistory.map(withDefaults));
        }
      } catch (error) {
        if (stale) return;
        setMatchHistory([]);
        setFailed(true);
        dispatch(setError({ errorMessage: error.message, success: false }));
      }
      setLoading(false);
    };

    getMatchHistory();
    return () => {
      stale = true;
    };
  }, [username, dispatch]);

  return { loading, failed, matchHistory };
};
