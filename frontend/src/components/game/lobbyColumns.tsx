import React from "react";
import {
  ColDef,
  ICellRendererParams,
  ValueGetterParams
} from "ag-grid-community";
import type { LobbyRow } from "./usePublicLobbies";

const sortable = { sortable: true, filter: true };

// A 30-character name, the longest allowed, fits two lines; a row grows for the odd one that
// wraps onto a third.
const PHONE_NAME = { minWidth: 256, autoHeight: true };

/** The lobby grid's columns; `openLobby` runs when a lobby's name is clicked. */
export const lobbyColumns = (
  openLobby: (lobbyId: string) => void,
  phone: boolean
): ColDef<LobbyRow>[] => [
  {
    headerName: "Lobby Name",
    field: "gameSettings.name",
    ...sortable,
    flex: 1.5,
    ...(phone && PHONE_NAME),
    cellRenderer: (params: ICellRendererParams<LobbyRow>) => (
      <span
        className="lobby-open"
        style={{ color: "#3498db", cursor: "pointer" }}
        onClick={() => openLobby(params.data.lobbyId)}
      >
        {params.value || `${params.data.host}'s Lobby`}
      </span>
    )
  },
  { headerName: "Host", field: "host", ...sortable, flex: 1 },
  {
    headerName: "Players",
    valueGetter: (params: ValueGetterParams<LobbyRow>) =>
      Object.keys(params.data.players || {}).length,
    ...sortable,
    flex: 0.8
  },
  { headerName: "Game Type", field: "gameType", ...sortable, flex: 1 },
  {
    headerName: "Questions",
    field: "gameSettings.numQuestions",
    ...sortable,
    flex: 0.8
  },
  {
    headerName: "Time",
    field: "gameSettings.timePerQuestion",
    ...sortable,
    flex: 0.8
  },
  {
    headerName: "Difficulty",
    field: "gameSettings.difficulty",
    ...sortable,
    flex: 0.8
  },
  {
    headerName: "Categories",
    valueGetter: (params: ValueGetterParams<LobbyRow>) =>
      (params.data.gameSettings.categories || []).join(", "),
    ...sortable,
    flex: 2
  }
];
