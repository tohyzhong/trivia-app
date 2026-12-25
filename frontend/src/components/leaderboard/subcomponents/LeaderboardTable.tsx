import React, { useState } from "react";
import { GridReadyEvent, SortChangedEvent } from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import "../../../styles/leaderboard.css";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import LeaderboardPodium from "./LeaderboardPodium";
import { leaderboardColumns } from "./leaderboardColumns";
import { RowData, useRankedRows } from "./useRankedRows";

interface Props {
  gameFormat: string;
  mode: string;
  category: string;
}

// The columns the server can rank by, and the statistic each one shows. The ratio columns are
// derived from two of them and are not sortable.
const SERVER_SORT: Record<string, string> = {
  correctAnswer: "correct",
  totalAnswer: "total",
  wonMatches: "wonMatches",
  totalMatches: "totalMatches",
  score: "score"
};

// The parent mounts the table again for another board, so the ranking starts from the correct answers.
const LeaderboardTable: React.FC<Props> = ({ gameFormat, mode, category }) => {
  const [sortField, setSortField] = useState<string>("correctAnswer");
  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const { loading, rowData } = useRankedRows({
    gameFormat,
    mode,
    category,
    sort: SERVER_SORT[sortField]
  });

  // The grid starts on the column the rows are ranked by.
  const onGridReady = (event: GridReadyEvent<RowData>) =>
    event.api.applyColumnState({
      state: [{ colId: sortField, sort: "desc" }],
      defaultState: { sort: null }
    });

  // The server ranks the rows (equal values share a rank); a click on a statistic asks it again.
  const onSortChanged = (event: SortChangedEvent<RowData>) => {
    const sorted = event.api.getColumnState().find((col) => col.sort);
    if (sorted && sorted.colId !== sortField) setSortField(sorted.colId);
  };

  return (
    <div className="leaderboard-container">
      {!loading && rowData && (
        <LeaderboardPodium
          podiumData={rowData.filter((entry) => entry.rank <= 3)}
          sortField={sortField}
        />
      )}
      {/* Mounted while a ranking loads, so a new one does not rebuild the grid or reset its page. */}
      <div className="ag-theme-alpine">
        <AgGridReact
          loading={loading}
          onGridReady={onGridReady}
          columnDefs={leaderboardColumns(mode, category, loggedInUser)}
          rowData={rowData}
          pagination={true}
          paginationPageSize={20}
          paginationPageSizeSelector={[20, 50, 100]}
          domLayout="autoHeight"
          onSortChanged={onSortChanged}
          multiSortKey={null}
          suppressColumnVirtualisation={true}
        />
      </div>
    </div>
  );
};

export default LeaderboardTable;
