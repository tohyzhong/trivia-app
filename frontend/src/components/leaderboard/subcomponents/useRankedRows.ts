import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../../redux/errorSlice";
import { api } from "../../../utils/api";
import type { Equipped } from "../../cosmetics/badge";

export interface RowData {
  username: string;
  profilePicture: string;
  level?: number;
  prestige?: number;
  equipped?: Equipped;
  correctAnswer: number;
  totalAnswer: number;
  correctRate?: number;
  wonMatches?: number;
  totalMatches?: number;
  winRate?: number;
  rank: number;
  score: number;
}

/** The boards that count matches and score: all categories, or the community's. */
export const countsMatches = (category: string) =>
  category === "Overall" || category === "Community";

// -1 marks a player with nothing to divide by.
const ratio = (part: number, whole: number) =>
  whole === 0 ? -1 : parseFloat(((part / whole) * 100).toFixed(2));

const withRates = (entry: RowData, category: string): RowData => ({
  ...entry,
  correctRate: ratio(entry.correctAnswer, entry.totalAnswer),
  winRate:
    countsMatches(category) &&
    typeof entry.wonMatches === "number" &&
    typeof entry.totalMatches === "number"
      ? ratio(entry.wonMatches, entry.totalMatches)
      : undefined
});

interface Ranking {
  gameFormat: string;
  mode: string;
  category: string;
  /** The statistic the server ranks the rows by. */
  sort: string;
}

/** One board's rows as the server ranks them, with the ratios worked out. */
export const useRankedRows = ({
  gameFormat,
  mode,
  category,
  sort
}: Ranking) => {
  const [loading, setLoading] = useState(true);
  const [rowData, setRowData] = useState<RowData[]>([]);
  const dispatch = useDispatch();

  useEffect(() => {
    // A reply for an earlier selection must not replace the current one.
    let stale = false;
    const fetchData = async () => {
      setLoading(true);
      setRowData([]);
      try {
        const query = new URLSearchParams({
          gameFormat,
          mode: mode.toLowerCase().replace("-", ""),
          category: category === "Overall" ? "overall" : category,
          sort
        });
        const data = await api<RowData[]>(`/api/leaderboard/stats?${query}`);
        if (stale) return;
        if (!Array.isArray(data)) {
          throw new Error("Unexpected response from the server");
        }
        setRowData(data.map((entry) => withRates(entry, category)));
      } catch (err) {
        if (stale) return;
        dispatch(setError({ errorMessage: err.message, success: false }));
      }
      if (!stale) setLoading(false);
    };
    fetchData();
    return () => {
      stale = true;
    };
  }, [gameFormat, mode, category, sort, dispatch]);

  return { loading, rowData };
};
