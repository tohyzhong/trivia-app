import React, { useEffect, useRef, useState } from "react";
import {
  ColDef,
  GridApi,
  ICellRendererParams,
  SortChangedEvent,
  SortDirection
} from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import defaultAvatar from "../../../assets/default-avatar.jpg";
import "../../../styles/leaderboard.css";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import LeaderboardPodium from "./LeaderboardPodium";
import { setError } from "../../../redux/errorSlice";
import { Link } from "react-router-dom";
import { api } from "../../../utils/api";

interface Props {
  gameFormat: string;
  mode: string;
  category: string;
}

interface RowData {
  username: string;
  profilePicture: string;
  correctAnswer: number;
  totalAnswer: number;
  correctRate?: number;
  wonMatches?: number;
  totalMatches?: number;
  winRate?: number;
  rank: number;
  score: number;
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
  const [loading, setLoading] = useState(true);
  const [rowData, setRowData] = useState<RowData[]>([]);
  const [sortField, setSortField] = useState<string>("correctAnswer");
  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const gridRef = useRef<AgGridReact<RowData>>(null);
  const [gridApi, setGridApi] = useState<GridApi<RowData> | null>(null);
  const dispatch = useDispatch();

  // The grid is built again after every load, so it shows the column the rows are ranked by.
  useEffect(() => {
    gridApi?.applyColumnState({
      state: [{ colId: sortField, sort: "desc" }],
      defaultState: { sort: null }
    });
  }, [gridApi]);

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
          sort: SERVER_SORT[sortField]
        });
        const data = await api<RowData[]>(`/api/leaderboard/stats?${query}`);
        if (stale) return;
        if (!Array.isArray(data)) {
          throw new Error("Unexpected response from the server");
        }
        const withRate = data.map((entry: RowData) => {
          const correct = entry.correctAnswer;
          const total = entry.totalAnswer;
          const correctRate =
            total === 0 ? -1 : parseFloat(((correct / total) * 100).toFixed(2));

          let winRate: number | undefined = undefined;
          if (
            (category === "Overall" || category === "Community") &&
            typeof entry.wonMatches === "number" &&
            typeof entry.totalMatches === "number"
          ) {
            winRate =
              entry.totalMatches === 0
                ? -1
                : parseFloat(
                    ((entry.wonMatches / entry.totalMatches) * 100).toFixed(2)
                  );
          }

          return { ...entry, correctRate, winRate };
        });

        setRowData(withRate);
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
  }, [gameFormat, mode, category, sortField]);

  // The server ranks the rows (equal values share a rank); a click on a statistic asks it again.
  const onSortChanged = (event: SortChangedEvent<RowData>) => {
    const sorted = event.api.getColumnState().find((col) => col.sort);
    if (sorted && sorted.colId !== sortField) setSortField(sorted.colId);
  };

  const columnDefs: ColDef<RowData>[] = [
    {
      headerName: "Rank",
      field: "rank",
      flex: 0.5,
      autoHeight: true,
      sortable: false,
      resizable: false,
      cellRenderer: (params: ICellRendererParams<RowData>) => {
        return (
          <strong>
            <span>
              {params.value === 1
                ? "🥇 "
                : params.value === 2
                  ? "🥈 "
                  : params.value === 3
                    ? "🥉 "
                    : ""}
            </span>
            {params.value}
          </strong>
        );
      }
    },
    {
      headerName: "Avatar",
      field: "profilePicture",
      flex: 0.5,
      autoHeight: true,
      sortable: false,
      resizable: false,
      cellRenderer: (params: ICellRendererParams<RowData>) => {
        const profilePic = params.value || defaultAvatar;
        return (
          <Link
            to={`/profile/${params.data.username}`}
            style={{
              width: "40px",
              height: "40px"
            }}
          >
            <img
              src={profilePic}
              alt={"test"}
              onError={(e) => (e.currentTarget.src = defaultAvatar)}
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "50%",
                cursor: "pointer",
                objectFit: "cover"
              }}
            />
          </Link>
        );
      }
    },
    {
      headerName: "Username",
      field: "username",
      sortable: false,
      resizable: false,
      filter: true,
      flex: 1.5,
      cellRenderer: (params: ICellRendererParams<RowData>) => {
        return (
          <Link
            to={`/profile/${params.data.username}`}
            style={{ all: "unset" }}
          >
            <span
              className="username-link"
              style={
                params.value === loggedInUser
                  ? { fontWeight: "bold", color: "lightblue" }
                  : undefined
              }
            >
              {params.value} {params.value === loggedInUser ? "(You)" : ""}
            </span>
          </Link>
        );
      }
    },
    {
      headerName: "Correct",
      field: "correctAnswer",
      flex: 0.6,
      sortable: true,
      resizable: false,
      sortingOrder: ["desc"]
    },
    {
      headerName: "Total",
      field: "totalAnswer",
      flex: 0.6,
      sortable: true,
      resizable: false,
      sortingOrder: ["desc"]
    },
    {
      headerName: "Correct %",
      field: "correctRate",
      flex: 0.6,
      sortable: false,
      resizable: false,
      valueFormatter: (params) =>
        params.value === -1 || params.value === undefined
          ? "N.A."
          : params.value.toFixed(2) + "%"
    },
    ...(((category === "Overall" || category === "Community") &&
    (mode === "Overall" || mode === "Versus")
      ? [
          {
            headerName: "Wins",
            field: "wonMatches",
            flex: 0.6,
            sortable: true,
            resizable: false,
            sortingOrder: ["desc"] as SortDirection[]
          },
          {
            headerName: "Matches",
            field: "totalMatches",
            flex: 0.6,
            sortable: true,
            resizable: false,
            sortingOrder: ["desc"] as SortDirection[]
          },
          {
            headerName: "Win %",
            field: "winRate",
            flex: 0.6,
            sortable: false,
            resizable: false,
            valueFormatter: (params) =>
              params.value === -1 || params.value === undefined
                ? "N.A."
                : params.value.toFixed(2) + "%"
          },
          {
            headerName: "Score",
            field: "score",
            flex: 0.6,
            sortable: true,
            resizable: false,
            sortingOrder: ["desc"] as SortDirection[],
            valueFormatter: (params) =>
              params.value === undefined
                ? 0
                : params.value.toLocaleString("en-US")
          }
        ]
      : category === "Overall" || category === "Community"
        ? [
            {
              headerName: "Score",
              field: "score",
              flex: 0.6,
              sortable: true,
              resizable: false,
              sortingOrder: ["desc"] as SortDirection[],
              valueFormatter: (params) =>
                params.value === undefined
                  ? 0
                  : params.value.toLocaleString("en-US")
            }
          ]
        : []) as ColDef<RowData>[])
  ];

  return (
    <div className="leaderboard-container">
      {!loading && rowData && (
        <LeaderboardPodium
          podiumData={rowData.filter((entry) => entry.rank <= 3)}
          sortField={sortField}
        />
      )}
      {!loading && rowData && (
        <div className="ag-theme-alpine">
          <AgGridReact
            ref={gridRef}
            onGridReady={(params) => {
              setGridApi(params.api);
            }}
            columnDefs={columnDefs}
            rowData={rowData}
            pagination={true}
            paginationPageSize={20}
            paginationPageSizeSelector={[20, 50, 100]}
            domLayout="autoHeight"
            onSortChanged={onSortChanged}
            multiSortKey={null}
          />
        </div>
      )}
    </div>
  );
};

export default LeaderboardTable;
