import React, { useEffect, useState, useRef } from "react";
import { AgGridReact } from "ag-grid-react";
import {
  ColDef,
  ICellRendererParams,
  ValueGetterParams
} from "ag-grid-community";
import { useNavigate } from "react-router-dom";
import "../../styles/LobbyBrowser.css";
import { IoClose, IoSettingsOutline } from "react-icons/io5";
import { playClickSound } from "../../utils/soundManager";
import SoundSettings from "./subcomponents/SoundSettings";
import { useInitSound } from "../../hooks/useInitSound";
import { useDispatch } from "react-redux";
import { setError } from "../../redux/errorSlice";
import { motion } from "framer-motion";
import CurrencyBar from "./subcomponents/CurrencyBar";
import { api } from "../../utils/api";

interface LobbyRow {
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

const LobbyBrowser: React.FC = () => {
  useInitSound("Lobby");
  const [isSoundPopupOpen, setIsSoundPopupOpen] = useState<boolean>(false);

  const [rowData, setRowData] = useState<LobbyRow[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading"
  );
  const gridRef = useRef<AgGridReact>(null);
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const [refreshes, setRefreshes] = useState(0);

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
  }, [refreshes]);

  const columnDefs: ColDef<LobbyRow>[] = [
    {
      headerName: "Lobby Name",
      field: "gameSettings.name",
      sortable: true,
      filter: true,
      flex: 1.5,
      cellRenderer: (params: ICellRendererParams<LobbyRow>) => (
        <span
          style={{ color: "#3498db", cursor: "pointer" }}
          onClick={() => {
            navigate(`/play/join/${params.data.lobbyId}`);
            playClickSound();
          }}
        >
          {params.value || `${params.data.host}'s Lobby`}
        </span>
      )
    },
    {
      headerName: "Host",
      field: "host",
      sortable: true,
      filter: true,
      flex: 1
    },
    {
      headerName: "Players",
      valueGetter: (params: ValueGetterParams<LobbyRow>) =>
        Object.keys(params.data.players || {}).length,
      sortable: true,
      filter: true,
      flex: 0.8
    },
    {
      headerName: "Game Type",
      field: "gameType",
      sortable: true,
      filter: true,
      flex: 1
    },
    {
      headerName: "Questions",
      field: "gameSettings.numQuestions",
      sortable: true,
      filter: true,
      flex: 0.8
    },
    {
      headerName: "Time",
      field: "gameSettings.timePerQuestion",
      sortable: true,
      filter: true,
      flex: 0.8
    },
    {
      headerName: "Difficulty",
      field: "gameSettings.difficulty",
      sortable: true,
      filter: true,
      flex: 0.8
    },
    {
      headerName: "Categories",
      valueGetter: (params: ValueGetterParams<LobbyRow>) =>
        (params.data.gameSettings.categories || []).join(", "),
      sortable: true,
      filter: true,
      flex: 2
    }
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <CurrencyBar />
      <div className="lobby-browser-container">
        <>
          <IoSettingsOutline
            onClick={() => {
              playClickSound();
              setIsSoundPopupOpen(true);
            }}
            className="sound-settings-icon"
          />
          <p className="hover-text-2 sound-settings-icon-text">Game Settings</p>

          {isSoundPopupOpen && (
            <div className="sound-settings-popup">
              <IoClose
                className="submode-select-close"
                onClick={() => {
                  playClickSound();
                  setIsSoundPopupOpen(false);
                }}
              />
              <SoundSettings />
            </div>
          )}
        </>

        <h1>Multiplayer Lobby Browser</h1>
        <button
          className="lobby-refresh-button"
          disabled={status === "loading"}
          onClick={() => {
            playClickSound();
            setStatus("loading");
            setRefreshes((count) => count + 1);
          }}
        >
          Refresh
        </button>
        {status === "loading" && (
          <h3 style={{ color: "White" }}>Loading lobbies...</h3>
        )}
        {status === "failed" && (
          <h3 style={{ color: "White" }}>Could not load lobbies</h3>
        )}
        {status === "ready" && rowData.length >= 1 && (
          <div className="ag-theme-alpine">
            <AgGridReact
              ref={gridRef}
              columnDefs={columnDefs}
              rowData={rowData}
              pagination={true}
              paginationPageSize={20}
              paginationPageSizeSelector={[20, 50, 100]}
              domLayout="autoHeight"
            />
          </div>
        )}
        {status === "ready" && rowData.length === 0 && (
          <h3 style={{ color: "White" }}>No Lobbies Found</h3>
        )}
      </div>
    </motion.div>
  );
};

export default LobbyBrowser;
