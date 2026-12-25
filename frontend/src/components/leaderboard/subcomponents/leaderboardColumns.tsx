import React from "react";
import {
  ColDef,
  ICellRendererParams,
  ValueFormatterParams
} from "ag-grid-community";
import { AvatarCell, RankCell, UsernameCell } from "./LeaderboardCells";
import { countsMatches, RowData } from "./useRankedRows";

const identityColumns = (loggedInUser: string): ColDef<RowData>[] => [
  {
    headerName: "Rank",
    field: "rank",
    flex: 0.5,
    minWidth: 72,
    autoHeight: true,
    sortable: false,
    resizable: false,
    cellRenderer: RankCell
  },
  {
    headerName: "Avatar",
    field: "profilePicture",
    flex: 0.5,
    minWidth: 80,
    autoHeight: true,
    sortable: false,
    resizable: false,
    cellRenderer: AvatarCell
  },
  {
    headerName: "Username",
    field: "username",
    sortable: false,
    resizable: false,
    filter: true,
    flex: 1.5,
    minWidth: 160,
    // A new renderer each time, so the grid redraws the cell when the session's name arrives.
    cellRenderer: (params: ICellRendererParams<RowData>) => (
      <UsernameCell {...params} loggedInUser={loggedInUser} />
    )
  }
];

// A statistic the server ranks by.
const countColumn = (
  headerName: string,
  field: keyof RowData
): ColDef<RowData> => ({
  headerName,
  field,
  flex: 0.6,
  minWidth: 96,
  sortable: true,
  resizable: false,
  sortingOrder: ["desc"]
});

// A ratio worked out from two statistics, so the server cannot rank by it.
const rateColumn = (
  headerName: string,
  field: keyof RowData
): ColDef<RowData> => ({
  headerName,
  field,
  flex: 0.6,
  minWidth: 96,
  sortable: false,
  resizable: false,
  valueFormatter: (params: ValueFormatterParams<RowData>) =>
    params.value === -1 || params.value === undefined
      ? "N.A."
      : params.value.toFixed(2) + "%"
});

const scoreColumn: ColDef<RowData> = {
  ...countColumn("Score", "score"),
  valueFormatter: (params) =>
    params.value === undefined ? 0 : params.value.toLocaleString("en-US")
};

const matchColumns: ColDef<RowData>[] = [
  countColumn("Wins", "wonMatches"),
  countColumn("Matches", "totalMatches"),
  rateColumn("Win %", "winRate")
];

export const leaderboardColumns = (
  mode: string,
  category: string,
  loggedInUser: string
): ColDef<RowData>[] => {
  const columns = [
    ...identityColumns(loggedInUser),
    countColumn("Correct", "correctAnswer"),
    countColumn("Total", "totalAnswer"),
    rateColumn("Correct %", "correctRate")
  ];
  if (!countsMatches(category)) return columns;
  // Only a versus match can be won.
  const matches = mode === "Overall" || mode === "Versus" ? matchColumns : [];
  return [...columns, ...matches, scoreColumn];
};
