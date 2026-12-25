import React from "react";
import { ColDef } from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import type { Friend } from "./useFriendLists";

interface FriendRowsProps {
  failed: boolean;
  /** undefined while the list is still loading */
  shown: Friend[] | undefined;
  /** What to show for a loaded list with nobody in it */
  empty: React.ReactNode;
  columnDefs: ColDef<Friend>[];
}

const FriendRows: React.FC<FriendRowsProps> = ({
  failed,
  shown,
  empty,
  columnDefs
}) => {
  if (failed) return <p>Could not load the friends list.</p>;
  if (!shown) return null;
  if (shown.length === 0) return <>{empty}</>;
  return (
    <div className="ag-theme-alpine">
      <AgGridReact
        pagination={true}
        paginationPageSize={20}
        paginationPageSizeSelector={[20, 50, 100]}
        columnDefs={columnDefs}
        rowData={shown}
        domLayout="autoHeight"
      />
    </div>
  );
};

export default FriendRows;
