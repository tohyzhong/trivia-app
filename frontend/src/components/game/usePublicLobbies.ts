import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../redux/errorSlice";
import { playClickSound } from "../../utils/soundManager";
import { api } from "../../utils/api";

export interface LobbyRow {
  lobbyId: string;
  host: string;
  players?: Record<string, unknown>;
  gameType: string;
  gameSettings: {
    name?: string;
    numQuestions: number;
    timePerQuestion: number;
    difficulty: string;
    categories?: string[];
  };
}

/** The public lobby list and where its loading stands; `refresh` asks the server again. */
export const usePublicLobbies = () => {
  const [rowData, setRowData] = useState<LobbyRow[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading"
  );
  const [refreshes, setRefreshes] = useState(0);
  const dispatch = useDispatch();

  useEffect(() => {
    const fetchLobbies = async () => {
      try {
        const data = await api<{ lobbies: LobbyRow[] }>("/api/lobby/public", {
          fallback: "Failed to fetch lobbies."
        });

        setRowData(data.lobbies ?? []);
        setStatus("ready");
      } catch (err) {
        setRowData([]);
        setStatus("failed");
        dispatch(setError({ errorMessage: err.message, success: false }));
      }
    };

    fetchLobbies();
  }, [refreshes, dispatch]);

  const refresh = () => {
    playClickSound();
    setStatus("loading");
    setRefreshes((count) => count + 1);
  };

  return { rowData, status, refresh };
};
