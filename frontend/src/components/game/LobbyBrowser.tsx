import React, { useRef } from "react";
import { AgGridReact } from "ag-grid-react";
import { useNavigate } from "react-router-dom";
import "../../styles/LobbyBrowser.css";
import { playClickSound } from "../../utils/soundManager";
import SoundPage from "./subcomponents/SoundPage";
import { useInitSound } from "../../hooks/useInitSound";
import { motion } from "framer-motion";
import CurrencyBar from "./subcomponents/CurrencyBar";
import { usePublicLobbies } from "./usePublicLobbies";
import { lobbyColumns } from "./lobbyColumns";

const LobbyBrowser: React.FC = () => {
  useInitSound("Lobby");

  const { rowData, status, refresh } = usePublicLobbies();
  const gridRef = useRef<AgGridReact>(null);
  const navigate = useNavigate();

  const columnDefs = lobbyColumns((lobbyId) => {
    navigate(`/play/join/${lobbyId}`);
    playClickSound();
  });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <CurrencyBar />
      <div className="lobby-browser-container">
        <SoundPage />

        <h1>Multiplayer Lobby Browser</h1>
        <button
          className="lobby-refresh-button"
          disabled={status === "loading"}
          onClick={refresh}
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
