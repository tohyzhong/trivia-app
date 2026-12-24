import React, { useEffect, useRef } from "react";
import { AgGridReact } from "ag-grid-react";
import { useNavigate } from "react-router-dom";
import "../../styles/LobbyBrowser.css";
import "../../styles/phone-pages.css";
import { useIsPhone } from "../../hooks/useIsPhone";
import { playClickSound } from "../../utils/soundManager";
import SoundPage from "./subcomponents/SoundPage";
import { useInitSound } from "../../hooks/useInitSound";
import { motion } from "framer-motion";
import CurrencyBar from "./subcomponents/CurrencyBar";
import { usePublicLobbies } from "./usePublicLobbies";
import { lobbyColumns } from "./lobbyColumns";
import EmptyState from "../EmptyState";
import BackLink from "../BackLink";

// Eight columns cannot share a phone's width; with this floor the grid scrolls inside itself.
const PHONE_COLUMN = { minWidth: 128 };

// ag-grid 33 puts role="presentation" on .ag-header-viewport, which axe rejects as a child of
// role="grid" (aria-required-children). Strip it, and strip it again if the grid re-renders.
function watchGridHeaderRoles(wrap: HTMLDivElement): () => void {
  const strip = () =>
    wrap
      .querySelectorAll('.ag-header-viewport[role="presentation"]')
      .forEach((el) => el.removeAttribute("role"));
  strip();
  const observer = new MutationObserver(strip);
  observer.observe(wrap, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["role"]
  });
  return () => observer.disconnect();
}

const LobbyBrowser: React.FC = () => {
  useInitSound("Lobby");

  const { rowData, status, refresh } = usePublicLobbies();
  const gridRef = useRef<AgGridReact>(null);
  const gridWrapRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const phone = useIsPhone();

  useEffect(() => {
    const wrap = gridWrapRef.current;
    if (!wrap) return;
    return watchGridHeaderRoles(wrap);
  }, []);

  const columnDefs = lobbyColumns((lobbyId) => {
    navigate(`/play/join/${lobbyId}`);
    playClickSound();
  }, phone);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <CurrencyBar />
      <div
        className="lobby-browser-container phone-page phone-card"
        ref={gridWrapRef}
      >
        <SoundPage />

        <BackLink to="/play" />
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
              defaultColDef={phone ? PHONE_COLUMN : undefined}
              suppressColumnVirtualisation={phone}
              rowData={rowData}
              pagination={true}
              paginationPageSize={20}
              paginationPageSizeSelector={[20, 50, 100]}
              domLayout="autoHeight"
            />
          </div>
        )}
        {status === "ready" && rowData.length === 0 && (
          <EmptyState
            icon="🎮"
            title="No Lobbies Found"
            hint="Open lobbies show up here. Start one and invite friends."
            next={{ label: "Host a game", to: "/play" }}
          />
        )}
      </div>
    </motion.div>
  );
};

export default LobbyBrowser;
