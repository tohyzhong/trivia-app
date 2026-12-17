import React from "react";
import { ColDef, ICellRendererParams } from "ag-grid-community";
import { Link } from "react-router-dom";
import ActionButton from "../ActionButton";
import AvatarLink from "../AvatarLink";
import type { Friend } from "./useFriendLists";

interface ColumnOptions {
  isOwner: boolean;
  incoming: boolean;
  gameBanned: boolean;
  busy: boolean;
  onAccept: (username: string) => void;
  onDecline: (username: string) => void;
}

const avatarColumn: ColDef<Friend> = {
  headerName: "Avatar",
  field: "profilePicture",
  flex: 1,
  minWidth: 64,
  autoHeight: true,
  sortable: false,
  resizable: false,
  cellRenderer: (params: ICellRendererParams<Friend>) => (
    <AvatarLink
      className="avatar-cell"
      username={params.data.username}
      picture={params.value}
      alt={params.data.username}
    />
  )
};

const usernameColumn: ColDef<Friend> = {
  headerName: "Username",
  field: "username",
  sortable: true,
  resizable: false,
  filter: true,
  flex: 3,
  minWidth: 112,
  cellRenderer: (params: ICellRendererParams<Friend>) => {
    return (
      <Link
        to={`/profile/${params.data.username}`}
        style={{
          all: "unset"
        }}
      >
        <span className="username-link">{params.value}</span>
      </Link>
    );
  }
};

const actionsColumn = ({
  incoming,
  gameBanned,
  busy,
  onAccept,
  onDecline
}: ColumnOptions): ColDef<Friend> => ({
  headerName: "Actions",
  flex: incoming ? 3 : 1.5,
  minWidth: incoming ? 160 : 152,
  sortable: false,
  resizable: false,
  cellRenderer: (params: ICellRendererParams<Friend>) => {
    return (
      <div className="actions-button-container">
        {incoming && !gameBanned && (
          <ActionButton
            className="accept-button"
            busy={busy}
            onClick={() => onAccept(params.data.username)}
          >
            Accept
          </ActionButton>
        )}
        <ActionButton
          className="decline-button"
          busy={busy}
          onClick={() => onDecline(params.data.username)}
        >
          {incoming ? "Decline" : "Remove Friend"}
        </ActionButton>
      </div>
    );
  }
});

// Only the owner of the list can act on its rows.
export const friendColumns = (options: ColumnOptions): ColDef<Friend>[] => [
  avatarColumn,
  usernameColumn,
  ...(options.isOwner ? [actionsColumn(options)] : [])
];
